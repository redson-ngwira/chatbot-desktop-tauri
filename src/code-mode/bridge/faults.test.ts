import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BRIDGE_ERROR_CODES,
  formatTransportError,
  fromCommandError,
  normalizeBridgeErrorCode,
  toBridgeFault,
} from './faults.ts';
import { formatTransportError as runtimeFormat } from '../../runtime/events.ts';

const E1_CODES = [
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
] as const;

describe('faults.ts E1 mirror (B-E1)', () => {
  it('mirrors the E1 union exactly, in contract order', () => {
    assert.deepEqual([...BRIDGE_ERROR_CODES], [...E1_CODES]);
  });

  it('renders every code through the single runtime text table', () => {
    for (const code of E1_CODES) {
      assert.equal(formatTransportError(code, 503), runtimeFormat(code, 503), code);
      assert.ok(formatTransportError(code).length > 10, code);
    }
    assert.ok(formatTransportError('http-status', 429).includes('429'));
    assert.ok(formatTransportError('sandbox').length > 0);
    assert.ok(formatTransportError('capability-denied').length > 0);
  });

  it('normalises retired display keys to exactly one E1 code each', () => {
    assert.equal(normalizeBridgeErrorCode('MODEL_UNAVAILABLE'), 'connect');
    assert.equal(normalizeBridgeErrorCode('NO_TOOL_SUPPORT'), 'capability-denied');
    assert.equal(normalizeBridgeErrorCode('CONTEXT_EXCEEDED'), 'unknown');
    assert.equal(normalizeBridgeErrorCode('LOCAL_UNREACHABLE'), 'connect');
    for (const code of E1_CODES) {
      assert.equal(normalizeBridgeErrorCode(code), code);
    }
  });

  it('maps unknown Rust strings to generic unknown without leaking prose', () => {
    const fault = toBridgeFault(
      { code: 'SOME_NEW_RUST_CODE', phase: 'stream', message: 'secret args here' },
      false,
    );
    assert.equal(fault.code, 'unknown');
    assert.equal(fault.message, formatTransportError('unknown'));
    assert.ok(!fault.message.includes('secret'));
  });

  it('carries willRetry TS-side only and formats text from code', () => {
    const fault = toBridgeFault(
      { code: 'http-status', phase: 'status', status: 429, retryAfterMs: 7000, message: 'x' },
      true,
    );
    assert.equal(fault.willRetry, true);
    assert.equal(fault.phase, 'status');
    assert.equal(fault.status, 429);
    assert.equal(fault.retryAfterMs, 7000);
    assert.ok(fault.message.includes('429'));
    const noRetry = toBridgeFault({ code: 'sandbox', phase: 'connect' }, false);
    assert.equal(noRetry.willRetry, false);
    assert.equal(noRetry.code, 'sandbox');
  });

  it('coerces unknown phases to connect and caps wire prose', () => {
    const fault = toBridgeFault(
      { code: 'connect', phase: 'sideways', message: 'y'.repeat(5000) },
      false,
    );
    assert.equal(fault.phase, 'connect');
    assert.ok(new TextEncoder().encode(fault.wireMessage).length <= 2048);
  });

  it('rejects local codes: none exist in the mirror (D-LOCAL=B)', () => {
    for (const local of ['local-unreachable', 'local-model-missing', 'local-capability-unsupported']) {
      assert.equal(normalizeBridgeErrorCode(local), 'unknown', local);
      assert.ok(!(BRIDGE_ERROR_CODES as readonly string[]).includes(local), local);
    }
  });
});

describe('fromCommandError', () => {
  it('maps command prose into E1 without leaking it into user text', () => {
    const fault = fromCommandError(new Error('sandbox denied by policy'));
    assert.equal(fault.code, 'sandbox');
    assert.equal(fault.phase, 'connect');
    assert.equal(fault.willRetry, false);
    assert.notEqual(fault.message, 'sandbox denied by policy');
    assert.equal(fault.wireMessage, 'sandbox denied by policy');
  });
  it('classifies capability, auth, timeout and cancellation failures', () => {
    assert.equal(fromCommandError('capability-denied: no grant').code, 'capability-denied');
    assert.equal(fromCommandError('auth-denied: sign in required').code, 'auth-denied');
    assert.equal(fromCommandError('request timed out').code, 'timeout');
    assert.equal(fromCommandError(new Error('cancelled by user')).code, 'cancelled');
  });
  it('falls back to unknown for unclassified prose', () => {
    assert.equal(fromCommandError('session not found').code, 'unknown');
    assert.equal(fromCommandError(undefined).code, 'unknown');
  });
});
