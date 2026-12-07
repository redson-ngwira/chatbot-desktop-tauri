// SE-10/11/17 mode activation: capability derivation from backend
// advertisement + per-mode validation. No fake enabled states.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
const match = (value: string, re: RegExp): void => assert.ok(re.test(value), `${value} !~ ${re}`);
import {
  REGEX_UNAVAILABLE_REASON,
  capabilityOf,
  deriveModeCapabilities,
  semanticsLineForMode,
  validateModeQuery,
} from './SearchModes.ts';

describe('deriveModeCapabilities (F22 activation)', () => {
  it('defaults: literal + regex available, structural/ranked absent (F9 rest)', () => {
    const caps = deriveModeCapabilities(undefined);
    assert.deepEqual(caps.map((c) => [c.id, c.state]), [
      ['literal', 'available'],
      ['regex', 'available'],
      ['structural', 'absent'],
      ['bm25', 'absent'],
    ]);
  });

  it('structural appears only with the pinned grammar advertised', () => {
    const caps = deriveModeCapabilities({ structuralGrammar: 'bash' });
    const structural = capabilityOf(caps, 'structural');
    assert.equal(structural.state, 'available');
    match(structural.label, /bash/);
    match(semanticsLineForMode('structural', caps), /bash/);
  });

  it('bm25 appears only when advertised true (experiment passed)', () => {
    assert.equal(capabilityOf(deriveModeCapabilities({ bm25: true }), 'bm25').state, 'available');
    assert.equal(capabilityOf(deriveModeCapabilities({ bm25: false }), 'bm25').state, 'absent');
    match(semanticsLineForMode('bm25', deriveModeCapabilities({ bm25: true })), /stays on this device/);
  });

  it('explicit regex:false downgrades to unavailable-labelled, never silent', () => {
    const regex = capabilityOf(deriveModeCapabilities({ regex: false }), 'regex');
    assert.equal(regex.state, 'unavailable');
    assert.equal(regex.reason, REGEX_UNAVAILABLE_REASON);
    match(regex.reason ?? '', /no silent fallback/i);
  });
});

describe('validateModeQuery', () => {
  it('literal keeps crate mirror semantics', () => {
    assert.equal(validateModeQuery('literal', 'fn main'), null);
    match(validateModeQuery('literal', 'a\nb') ?? '', /Line breaks/);
    match(validateModeQuery('literal', 'x'.repeat(513)) ?? '', /too long/);
  });

  it('regex binds length 512; invalid-pattern handling stays host-side', () => {
    assert.equal(validateModeQuery('regex', 'fn\\s+\\w+_test'), null);
    assert.equal(validateModeQuery('regex', '['), null); // host names the error
    match(validateModeQuery('regex', 'x'.repeat(513)) ?? '', /512/);
    match(validateModeQuery('regex', '') ?? '', /empty/);
  });

  it('structural/bm25 bound like regex patterns', () => {
    assert.equal(validateModeQuery('structural', 'unwrap_$X'), null);
    match(validateModeQuery('structural', 'x'.repeat(513)) ?? '', /Pattern too long/);
    assert.equal(validateModeQuery('bm25', 'auth token refresh'), null);
    match(validateModeQuery('bm25', 'a\nb') ?? '', /Line breaks/);
  });
});

describe('semantics lines per mode', () => {
  it('literal line stays the SE-04 sentence; regex names named errors', () => {
    const caps = deriveModeCapabilities(undefined);
    match(semanticsLineForMode('literal', caps), /literal substring/);
    match(semanticsLineForMode('regex', caps), /named errors, never literal fallback/);
  });
});
