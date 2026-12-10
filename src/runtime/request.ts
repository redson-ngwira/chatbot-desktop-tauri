import { Channel, invoke } from '@tauri-apps/api/core';
import { abortError, TransportError, type ApiEvent, type Status } from './events';
import { encodeBody, fromBase64 } from './encoding';
import { newId } from './id';
import { recordTransportRecovery } from './diagnostics';
import {
  normalizeTransportError,
  recordAttemptFailure,
  type AttemptContext,
  type AttemptState,
  type FailureInfo,
} from './transportError';
import {
  classifyResponseFailure,
  decideRetry,
  retryCount,
  waitBeforeRetry,
  type RetryDecision,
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

async function attempt(
  path: string,
  options: RequestInit,
  ctx: AttemptContext,
  state: AttemptState,
  onPostResponseFailure: (failure: FailureInfo) => void,
): Promise<Response> {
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
        state.statusSeen = true;
        resolveStatus({
          status: event.status,
          statusText: event.statusText,
          headers: event.headers,
        });
        break;
      case 'chunk':
        state.seenChunk = true;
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
      case 'error': {
        const failure: FailureInfo = {
          code: event.code ?? 'unknown',
          phase: event.phase ?? 'stream',
          status: event.status,
          retryAfterMs: event.retryAfterMs,
        };
        // Post-response failures reject the body stream the consumer
        // already holds; the loop cannot retry them (response handed
        // out), so record once here with willRetry=false.
        if (state.statusSeen && !state.notified) {
          state.notified = true;
          onPostResponseFailure(failure);
        }
        fail(
          new TransportError({
            ...failure,
            wireMessage: event.message,
            attempt: ctx.attempt,
            logicalId: ctx.logicalId,
            attemptId: ctx.attemptId,
            seenChunk: state.seenChunk,
            aborted: !!signal?.aborted,
          }),
        );
        break;
      }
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
    // A rejected invoke never reached the proxy (Tauri ACL / command
    // validation), so it is capability-denied, not a network failure.
    // Network failures arrive as channel error events instead.
    const aborted = !!signal?.aborted;
    const wireMessage = error instanceof Error ? error.message : String(error);
    fail(
      new TransportError({
        code: aborted ? 'cancelled' : 'capability-denied',
        phase: 'connect',
        wireMessage,
        attempt: ctx.attempt,
        logicalId: ctx.logicalId,
        attemptId: ctx.attemptId,
        seenChunk: state.seenChunk,
        aborted,
      }),
    );
  });

  return response;
}

// A Render free-tier cold start can return an HTML page or a 5xx response.
// Retry idempotent GraphQL reads before the UI collapses them into a generic
// "couldn't connect" error. One attempt counter per logical request
// (all phases); each request() call is a NEW logical request with a
// fresh logicalId and counter -- session overflow-recovery rides that
// rule, at most once per user turn at the session layer (X-11).
export async function request(path: string, options: RequestInit = {}): Promise<Response> {
  const logicalId = newId();
  const maximum = retryCount(path, options.body);
  let lastError: unknown;
  let lastFailure: FailureInfo | undefined;
  let failures = 0;
  for (let index = 0; index < maximum; index += 1) {
    const ctx: AttemptContext = { logicalId, attemptId: newId(), attempt: index };
    const state: AttemptState = { seenChunk: false, statusSeen: false, notified: false };
    try {
      const response = await attempt(path, options, ctx, state, (failure) =>
        recordAttemptFailure(ctx, path, failure, false, 'terminal'),
      );
      const statusFailure = classifyResponseFailure(
        response.status,
        response.headers.get('content-type'),
        response.headers.get('retry-after'),
        path,
      );
      if (statusFailure && maximum > 1) {
        const decision: RetryDecision = decideRetry({
          ...statusFailure,
          attempt: index,
          maxAttempts: maximum,
          seenChunk: state.seenChunk,
          aborted: !!options.signal?.aborted,
        });
        if (!state.notified) {
          state.notified = true;
          recordAttemptFailure(
            ctx,
            path,
            statusFailure,
            decision.kind !== 'never',
            decision.kind === 'never' ? 'terminal' : undefined,
            decision.kind !== 'never' ? decision.delayMs : undefined,
          );
        }
        if (decision.kind === 'never') return response;
        failures += 1;
        lastFailure = statusFailure;
        void response.body?.cancel().catch(() => undefined);
        if (await waitBeforeRetry(index, options.signal ?? undefined, decision.delayMs)) continue;
        return response;
      }
      if (failures > 0 && response.status < 400 && lastFailure) {
        recordTransportRecovery({
          logicalId,
          attemptId: ctx.attemptId,
          path,
          code: lastFailure.code,
          status: lastFailure.status,
          attempt: index + 1,
          phase: lastFailure.phase,
        });
      }
      return response;
    } catch (error) {
      const transport = normalizeTransportError(error, state, ctx, options.signal ?? undefined);
      const decision: RetryDecision = decideRetry({
        code: transport.code,
        phase: transport.phase,
        status: transport.status,
        retryAfterMs: transport.retryAfterMs,
        attempt: index,
        maxAttempts: maximum,
        seenChunk: state.seenChunk,
        aborted: !!options.signal?.aborted,
      });
      transport.willRetry = decision.kind !== 'never';
      if (!state.notified) {
        state.notified = true;
        recordAttemptFailure(
          ctx,
          path,
          transport,
          transport.willRetry,
          transport.willRetry ? undefined : 'terminal',
          decision.kind !== 'never' ? decision.delayMs : undefined,
        );
      }
      failures += 1;
      lastFailure = transport;
      lastError = transport;
      if (
        decision.kind !== 'never' &&
        (await waitBeforeRetry(index, options.signal ?? undefined, decision.delayMs))
      ) {
        continue;
      }
      throw transport;
    }
  }
  throw lastError;
}
