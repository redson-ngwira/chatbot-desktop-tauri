// E2 retry decision table (pure data + pure function; request.ts owns
// the seenChunk gate state and feeds it in). Complete table:
// Never | ServerDirected | Backoff. Budgets do not compound: one
// attempt counter per logical request across connect/status/stream.
// The older GraphQL-only eligibility (retryCount) and cold-start
// behaviour are preserved as rows/gates below.

import type { ErrorCode, Phase } from './events.ts';

export const MAX_ATTEMPTS = 3;
export const RETRY_AFTER_CAP_MS = 30_000;
const BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 8000;
const JITTER_MS = 250;

export type RetryDecision =
  | { kind: 'never'; reason: string }
  | { kind: 'server-directed'; delayMs: number }
  | { kind: 'backoff'; delayMs: number };

export interface RetryInput {
  code: ErrorCode;
  phase: Phase;
  status?: number;
  retryAfterMs?: number;
  /** 0-based index of the attempt that just failed. */
  attempt: number;
  maxAttempts: number;
  /** True once any chunk event has arrived for this attempt. */
  seenChunk: boolean;
  aborted: boolean;
}

export function backoffDelayMs(attempt: number, rand: () => number = Math.random): number {
  const exponential = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempt));
  return exponential + Math.floor(rand() * JITTER_MS);
}

export function decideRetry(input: RetryInput, rand: () => number = Math.random): RetryDecision {
  if (input.aborted || input.code === 'cancelled') return { kind: 'never', reason: 'cancelled' };
  // The seenChunk gate: no retry past first chunk, ever.
  if (input.seenChunk) return { kind: 'never', reason: 'after-first-chunk' };
  if (input.attempt + 1 >= input.maxAttempts) return { kind: 'never', reason: 'budget-exhausted' };
  switch (input.code) {
    case 'auth-denied':
      return { kind: 'never', reason: 'auth-denied' };
    case 'capability-denied':
      return { kind: 'never', reason: 'capability-denied' };
    case 'sandbox':
      return { kind: 'never', reason: 'sandbox-unavailable' };
    case 'cold-start-html':
      return { kind: 'backoff', delayMs: backoffDelayMs(input.attempt, rand) };
    case 'http-status': {
      if (input.status === 429) {
        // Honour Retry-After up to the cap; beyond it, give up and
        // surface the error -- never wait out a provider-set delay.
        if (input.retryAfterMs !== undefined && input.retryAfterMs > RETRY_AFTER_CAP_MS) {
          return { kind: 'never', reason: 'retry-after-over-cap' };
        }
        return {
          kind: 'server-directed',
          delayMs: input.retryAfterMs ?? backoffDelayMs(input.attempt, rand),
        };
      }
      if (input.status !== undefined && input.status >= 500) {
        return { kind: 'backoff', delayMs: backoffDelayMs(input.attempt, rand) };
      }
      return { kind: 'never', reason: 'http-4xx' };
    }
    case 'connect':
    case 'timeout':
    case 'stream-interrupted':
    case 'unknown':
      // Pre-first-chunk only (gate above). Unknown also covers the
      // pre-14a behaviour: any non-abort error retried within the
      // eligible GraphQL-query budget.
      return { kind: 'backoff', delayMs: backoffDelayMs(input.attempt, rand) };
  }
}

/** Parse a Retry-After header (delta-seconds or HTTP-date) to ms. */
export function parseRetryAfterMs(value: string | null, nowMs: number = Date.now()): number | undefined {
  if (value === null) return undefined;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const date = Date.parse(trimmed);
  return Number.isNaN(date) ? undefined : Math.max(0, date - nowMs);
}

export interface StatusFailure {
  code: ErrorCode;
  phase: 'status';
  status: number;
  retryAfterMs?: number;
}

/**
 * Classify a received HTTP response as a (pre-chunk) failure the retry
 * table should judge, or undefined when the response stands as-is.
 * Mirrors the Rust `from_status` rows for the statuses TS receives;
 * the cold-start row preserves the prior GraphQL behaviour exactly
 * (200 + /api/graphql + non-JSON content type).
 */
export function classifyResponseFailure(
  status: number,
  contentType: string | null,
  retryAfter: string | null,
  path: string,
): StatusFailure | undefined {
  const retryAfterMs = parseRetryAfterMs(retryAfter);
  if (status === 401 || status === 403) return { code: 'auth-denied', phase: 'status', status };
  if (status === 200 && path.startsWith('/api/graphql') && !/json/i.test(contentType ?? '')) {
    return { code: 'cold-start-html', phase: 'status', status };
  }
  if (status === 429 || status >= 500) {
    return { code: 'http-status', phase: 'status', status, retryAfterMs };
  }
  return undefined;
}

// --- Legacy exported shapes (kept compatible for existing callers) ---

export function retryCount(path: string, body?: BodyInit | null): number {
  if (path !== '/api/graphql' || typeof body !== 'string') return 1;
  try {
    const { query } = JSON.parse(body) as { query?: unknown };
    return typeof query === 'string' && /^\s*(?:query\b|\{)/.test(query) ? MAX_ATTEMPTS : 1;
  } catch {
    return 1;
  }
}

export function isRetryableResponse(response: Response, path: string): boolean {
  const type = response.headers.get('content-type') || '';
  if (response.status === 429 || response.status >= 500) return true;
  // A cold Render instance can return an HTML wake-up page with HTTP 200.
  return path.startsWith('/api/graphql') && response.status === 200 && !/json/i.test(type);
}

export function isRetryableError(error: unknown): boolean {
  const shaped = error as { name?: string; code?: string } | null;
  if (shaped?.name === 'AbortError') return false;
  if (shaped?.name === 'TransportError' && shaped.code === 'cancelled') return false;
  return true;
}

/** Cancellable wait: abort wins and resolves false; never waits past the cap. */
export async function waitBeforeRetry(
  index: number,
  signal?: AbortSignal,
  delayMs?: number,
): Promise<boolean> {
  const delay = Math.min(delayMs ?? backoffDelayMs(index), RETRY_AFTER_CAP_MS);
  return new Promise<boolean>((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve(true);
    }, delay);
    const abort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal?.addEventListener('abort', abort, { once: true });
  });
}
