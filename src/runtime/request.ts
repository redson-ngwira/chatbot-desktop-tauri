import { Channel, invoke } from '@tauri-apps/api/core';
import { abortError, type ApiEvent, type Status } from './events';
import { encodeBody, fromBase64 } from './encoding';
import { newId } from './id';
import { notifyTransportError } from './diagnostics';
import {
  isRetryableError,
  isRetryableResponse,
  retryCount,
  waitBeforeRetry,
} from './retry';

const STRIP = [
  'content-length',
  'host',
  'origin',
  'sec-fetch-site',
  'sec-fetch-mode',
  'sec-fetch-dest',
  'connection',
  'transfer-encoding',
  'accept-encoding',
];

const EMPTY_BODY = new Set([204, 205, 304]);

async function attempt(path: string, options: RequestInit = {}): Promise<Response> {
  const requestId = newId();
  const headers = new Headers(options.headers);
  for (const name of STRIP) headers.delete(name);
  const body = await encodeBody(options.body, headers);

  let resolveStatus!: (status: Status) => void;
  let rejectStatus!: (error: unknown) => void;
  const status = new Promise<Status>((resolve, reject) => {
    resolveStatus = resolve;
    rejectStatus = reject;
  });

  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  let terminal = false;
  const stream = new ReadableStream<Uint8Array>({
    start(next) {
      controller = next;
    },
    cancel() {
      void invoke('cancel_request', { requestId }).catch(() => undefined);
      fail(new DOMException('Request cancelled', 'AbortError'));
    },
  });

  const response = status.then((value) => {
    const responseHeaders = new Headers(value.headers);
    if (EMPTY_BODY.has(value.status)) {
      return new Response(null, {
        status: value.status,
        statusText: value.statusText,
        headers: responseHeaders,
      });
    }
    return new Response(stream, {
      status: value.status,
      statusText: value.statusText,
      headers: responseHeaders,
    });
  });

  const signal = options.signal;
  const onAbort = () => {
    void invoke('cancel_request', { requestId }).catch(() => undefined);
    fail(signal ? abortError(signal) : new DOMException('Request cancelled', 'AbortError'));
  };
  const cleanup = () => signal?.removeEventListener('abort', onAbort);

  function fail(error: unknown) {
    if (terminal) return;
    terminal = true;
    cleanup();
    rejectStatus(error);
    try {
      controller?.error(error);
    } catch {
      // The consumer may already have cancelled the stream.
    }
  }

  if (signal?.aborted) {
    fail(abortError(signal));
    return response;
  }
  signal?.addEventListener('abort', onAbort, { once: true });

  const channel = new Channel<ApiEvent>((event) => {
    if (terminal && event.type !== 'error') return;
    switch (event.type) {
      case 'status':
        resolveStatus({
          status: event.status,
          statusText: event.statusText,
          headers: event.headers,
        });
        break;
      case 'chunk':
        try {
          controller?.enqueue(fromBase64(event.data));
        } catch {
          void invoke('cancel_request', { requestId }).catch(() => undefined);
        }
        break;
      case 'end':
        terminal = true;
        cleanup();
        try {
          controller?.close();
        } catch {
          // Already closed or cancelled by the consumer.
        }
        break;
      case 'error':
        notifyTransportError(event.message);
        fail(new Error(event.message));
        break;
    }
  });

  void invoke('api_request', {
    requestId,
    path,
    method: (options.method ?? 'GET').toUpperCase(),
    headers: Array.from(headers.entries()),
    body,
    channel,
  }).catch((error: unknown) => {
    const failure = error instanceof Error ? error : new Error(String(error));
    notifyTransportError(failure.message);
    fail(failure);
  });

  return response;
}

// A Render free-tier cold start can return an HTML page or a 5xx response.
// Retry idempotent GraphQL reads before the UI collapses them into a generic
// "couldn't connect" error.
export async function request(path: string, options: RequestInit = {}): Promise<Response> {
  const maximum = retryCount(path, options.body);
  let lastError: unknown;
  for (let index = 0; index < maximum; index += 1) {
    try {
      const response = await attempt(path, options);
      if (index < maximum - 1 && isRetryableResponse(response, path)) {
        void response.body?.cancel().catch(() => undefined);
        if (await waitBeforeRetry(index, options.signal ?? undefined)) continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (
        index < maximum - 1 &&
        isRetryableError(error) &&
        !options.signal?.aborted &&
        (await waitBeforeRetry(index, options.signal ?? undefined))
      ) {
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}
