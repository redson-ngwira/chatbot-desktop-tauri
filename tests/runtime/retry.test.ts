import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  backoffDelayMs,
  classifyResponseFailure,
  decideRetry,
  isRetryableError,
  isRetryableResponse,
  parseRetryAfterMs,
  RETRY_AFTER_CAP_MS,
  retryCount,
  waitBeforeRetry,
  type RetryInput,
} from '../../src/runtime/retry.ts';

const zero = () => 0;

function input(overrides: Partial<RetryInput>): RetryInput {
  return {
    code: 'connect',
    phase: 'connect',
    attempt: 0,
    maxAttempts: 3,
    seenChunk: false,
    aborted: false,
    ...overrides,
  };
}

describe('decideRetry table (E2)', () => {
  it('retries pre-status connect failures with backoff', () => {
    assert.deepEqual(decideRetry(input({}), zero), { kind: 'backoff', delayMs: 1000 });
  });

  it('retries a pre-first-chunk stream failure', () => {
    assert.deepEqual(
      decideRetry(input({ code: 'stream-interrupted', phase: 'stream' }), zero),
      { kind: 'backoff', delayMs: 1000 },
    );
  });

  it('never retries after the first chunk (seenChunk gate)', () => {
    for (const failure of [
      input({ code: 'stream-interrupted', phase: 'stream', seenChunk: true }),
      input({ code: 'connect', seenChunk: true }),
      input({ code: 'http-status', phase: 'status', status: 500, seenChunk: true }),
      input({ code: 'cold-start-html', phase: 'status', status: 200, seenChunk: true }),
    ]) {
      assert.deepEqual(decideRetry(failure, zero), { kind: 'never', reason: 'after-first-chunk' });
    }
  });

  it('never retries cancelled or aborted outcomes', () => {
    assert.equal(decideRetry(input({ code: 'cancelled' }), zero).kind, 'never');
    assert.equal(decideRetry(input({ aborted: true }), zero).kind, 'never');
  });

  it('never retries auth, capability, sandbox, or non-429 4xx', () => {
    for (const failure of [
      input({ code: 'auth-denied', phase: 'status', status: 401 }),
      input({ code: 'capability-denied' }),
      input({ code: 'sandbox' }),
      input({ code: 'http-status', phase: 'status', status: 404 }),
      input({ code: 'http-status', phase: 'status', status: 400 }),
    ]) {
      assert.equal(decideRetry(failure, zero).kind, 'never');
    }
  });

  it('retries 5xx with backoff and cold-start-html with backoff', () => {
    assert.equal(
      decideRetry(input({ code: 'http-status', phase: 'status', status: 503 }), zero).kind,
      'backoff',
    );
    assert.deepEqual(
      decideRetry(input({ code: 'cold-start-html', phase: 'status', status: 200 }), zero),
      { kind: 'backoff', delayMs: 1000 },
    );
  });

  it('honours Retry-After for 429 up to the 30s cap, then gives up', () => {
    const throttled = (retryAfterMs?: number) =>
      input({ code: 'http-status', phase: 'status', status: 429, retryAfterMs });
    assert.deepEqual(decideRetry(throttled(5000), zero), {
      kind: 'server-directed',
      delayMs: 5000,
    });
    assert.deepEqual(decideRetry(throttled(RETRY_AFTER_CAP_MS), zero), {
      kind: 'server-directed',
      delayMs: RETRY_AFTER_CAP_MS,
    });
    // A 31s provider delay is surfaced, never waited out.
    assert.deepEqual(decideRetry(throttled(31_000), zero), {
      kind: 'never',
      reason: 'retry-after-over-cap',
    });
    // Absent header falls back to capped backoff, still server-directed kind.
    assert.deepEqual(decideRetry(throttled(undefined), zero), {
      kind: 'server-directed',
      delayMs: 1000,
    });
  });

  it('one budget per logical request across phases', () => {
    assert.equal(decideRetry(input({ attempt: 2 }), zero).kind, 'never'); // 3rd failure exhausts
    assert.equal(decideRetry(input({ maxAttempts: 1 }), zero).kind, 'never');
    assert.equal(decideRetry(input({ attempt: 1 }), zero).kind, 'backoff');
  });
});

describe('backoffDelayMs', () => {
  it('is exponential with a cap (jitter injected deterministically)', () => {
    assert.equal(backoffDelayMs(0, zero), 1000);
    assert.equal(backoffDelayMs(1, zero), 2000);
    assert.equal(backoffDelayMs(2, zero), 4000);
    assert.equal(backoffDelayMs(10, zero), 8000);
    assert.equal(backoffDelayMs(0, () => 0.5), 1125);
  });
});

describe('parseRetryAfterMs', () => {
  it('parses delta-seconds and HTTP dates, rejects garbage', () => {
    assert.equal(parseRetryAfterMs('30'), 30_000);
    assert.equal(parseRetryAfterMs(' 5 '), 5000);
    assert.equal(parseRetryAfterMs(null), undefined);
    assert.equal(parseRetryAfterMs('soon'), undefined);
    const now = Date.parse('Tue, 14 Nov 2023 22:13:20 GMT');
    assert.equal(parseRetryAfterMs('Tue, 14 Nov 2023 22:13:32 GMT', now), 12_000);
    assert.equal(parseRetryAfterMs('Tue, 14 Nov 2023 22:13:00 GMT', now), 0);
  });
});

describe('classifyResponseFailure (status mirror)', () => {
  it('maps statuses to E1 codes', () => {
    assert.equal(classifyResponseFailure(401, 'application/json', null, '/api/graphql')?.code, 'auth-denied');
    assert.equal(classifyResponseFailure(403, 'application/json', null, '/api/graphql')?.code, 'auth-denied');
    assert.deepEqual(classifyResponseFailure(429, null, '7', '/api/graphql'), {
      code: 'http-status',
      phase: 'status',
      status: 429,
      retryAfterMs: 7000,
    });
    assert.equal(classifyResponseFailure(503, null, null, '/api/graphql')?.code, 'http-status');
  });

  it('preserves the GraphQL cold-start row and leaves other responses standing', () => {
    assert.equal(
      classifyResponseFailure(200, 'text/html', null, '/api/graphql')?.code,
      'cold-start-html',
    );
    assert.equal(classifyResponseFailure(200, 'application/json', null, '/api/graphql'), undefined);
    assert.equal(classifyResponseFailure(200, 'text/html', null, '/api/chat'), undefined);
    assert.equal(classifyResponseFailure(404, 'application/json', null, '/api/graphql'), undefined);
    assert.equal(classifyResponseFailure(204, null, null, '/api/graphql'), undefined);
  });
});

describe('legacy exported shapes', () => {
  it('retryCount keeps the GraphQL-query-only gate', () => {
    const query = JSON.stringify({ query: 'query { me { id } }' });
    const mutation = JSON.stringify({ query: 'mutation { x }' });
    assert.equal(retryCount('/api/graphql', query), 3);
    assert.equal(retryCount('/api/graphql', JSON.stringify({ query: '{ me { id } }' })), 3);
    assert.equal(retryCount('/api/graphql', mutation), 1);
    assert.equal(retryCount('/api/chat', query), 1);
    assert.equal(retryCount('/api/graphql', 'not json'), 1);
    assert.equal(retryCount('/api/graphql', null), 1);
  });

  it('isRetryableResponse matches the prior behaviour', () => {
    const response = (status: number, type: string) =>
      new Response(null, { status, headers: { 'content-type': type } });
    assert.equal(isRetryableResponse(response(429, 'application/json'), '/api/graphql'), true);
    assert.equal(isRetryableResponse(response(500, 'application/json'), '/api/graphql'), true);
    assert.equal(isRetryableResponse(response(200, 'text/html'), '/api/graphql'), true);
    assert.equal(isRetryableResponse(response(200, 'application/json'), '/api/graphql'), false);
    assert.equal(isRetryableResponse(response(404, 'application/json'), '/api/graphql'), false);
  });

  it('isRetryableError excludes aborts', () => {
    assert.equal(isRetryableError(new Error('boom')), true);
    assert.equal(isRetryableError(new DOMException('x', 'AbortError')), false);
  });

  it('waitBeforeRetry resolves and aborts win', async () => {
    assert.equal(await waitBeforeRetry(0, undefined, 1), true);
    const controller = new AbortController();
    controller.abort();
    assert.equal(await waitBeforeRetry(0, controller.signal, 60_000), false);
  });
});
