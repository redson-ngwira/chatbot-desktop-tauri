import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  capMessage,
  formatTransportError,
  MESSAGE_CAP_BYTES,
  terminalStateFor,
  TransportError,
  type ApiEvent,
  type Banner,
  type ErrorCode,
} from '../../src/runtime/events.ts';

const CODES: ErrorCode[] = [
  'connect',
  'timeout',
  'http-status',
  'stream-interrupted',
  'cancelled',
  'auth-denied',
  'sandbox',
  'capability-denied',
  'cold-start-html',
  'unknown',
];

describe('formatTransportError (user text from code)', () => {
  it('names a cause and remedy shape for every E1 code', () => {
    for (const code of CODES) {
      const text = formatTransportError(code, 503);
      assert.ok(text.length > 10, `${code}: ${text}`);
    }
    assert.ok(formatTransportError('http-status', 503).includes('503'));
    assert.ok(formatTransportError('auth-denied').includes('Sign in'));
  });
});

describe('capMessage', () => {
  it('enforces the 2 KiB cap on ASCII and multibyte text', () => {
    assert.equal(capMessage('a'.repeat(3000)).length, MESSAGE_CAP_BYTES);
    const capped = capMessage('€'.repeat(1000));
    assert.ok(new TextEncoder().encode(capped).length <= MESSAGE_CAP_BYTES);
    assert.ok([...capped].every((char) => char === '€'));
    assert.equal(capMessage('short'), 'short');
  });
});

describe('TransportError', () => {
  it('carries code/phase/ids, formats from code, caps wire prose', () => {
    const error = new TransportError({
      code: 'connect',
      phase: 'connect',
      wireMessage: 'x'.repeat(5000),
      attempt: 0,
      logicalId: 'logical-1',
      attemptId: 'attempt-1',
    });
    assert.ok(error instanceof Error);
    assert.equal(error.name, 'TransportError');
    assert.equal(error.message, formatTransportError('connect'));
    assert.ok(new TextEncoder().encode(error.wireMessage).length <= MESSAGE_CAP_BYTES);
    assert.equal(error.willRetry, false);
    assert.equal(error.logicalId, 'logical-1');
    assert.equal(error.terminalState, 'outcome-unknown');
  });
});

describe('terminalStateFor (E5)', () => {
  it('maps cancelled and mid-stream breaks to interrupted', () => {
    assert.equal(terminalStateFor({ code: 'cancelled', phase: 'connect', seenChunk: false, aborted: false }), 'interrupted');
    assert.equal(terminalStateFor({ code: 'connect', phase: 'connect', seenChunk: false, aborted: true }), 'interrupted');
    assert.equal(terminalStateFor({ code: 'stream-interrupted', phase: 'stream', seenChunk: true, aborted: false }), 'interrupted');
  });

  it('maps pre-response failures to outcome-unknown and ran-errored to failed', () => {
    assert.equal(terminalStateFor({ code: 'connect', phase: 'connect', seenChunk: false, aborted: false }), 'outcome-unknown');
    assert.equal(terminalStateFor({ code: 'timeout', phase: 'connect', seenChunk: false, aborted: false }), 'outcome-unknown');
    assert.equal(terminalStateFor({ code: 'http-status', phase: 'status', seenChunk: false, aborted: false }), 'failed');
    assert.equal(terminalStateFor({ code: 'stream-interrupted', phase: 'stream', seenChunk: false, aborted: false }), 'failed');
  });
});

describe('wire mirror + Banner (E15 type)', () => {
  it('ApiEvent error variant carries the additive E1 fields', () => {
    const event: ApiEvent = {
      type: 'error',
      code: 'http-status',
      message: 'boom',
      phase: 'status',
      status: 429,
      retryAfterMs: 7000,
    };
    assert.equal(event.type, 'error');
    const bare: ApiEvent = { type: 'error', code: 'unknown', message: 'x', phase: 'connect' };
    assert.equal(bare.type, 'error');
  });

  it('Banner is data-only with optional retryAction', () => {
    const banner: Banner = {
      id: 'b1',
      scope: 'readiness',
      message: 'Sign in required.',
      retryAction: { label: 'Try again', actionId: 'auth:retry' },
      dismissible: true,
    };
    assert.equal(banner.retryAction?.actionId, 'auth:retry');
    const plain: Banner = { id: 'b2', scope: 'global', message: 'Down.', dismissible: false };
    assert.equal(plain.retryAction, undefined);
  });
});
