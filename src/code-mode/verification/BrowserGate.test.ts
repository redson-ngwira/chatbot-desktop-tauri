// Seven-gate checklist fixtures (V-12/B14): honest defaults, the
// all-seven-pass rule for any T2 claim, unavailable-by-platform as a
// recorded finding that still blocks the claim.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GATE_DEFS, DEFAULT_PROBE_LEGS, defaultGateResults, evaluateGates,
  evaluateLegs, gateSummary, t2ClaimAllowed, type GateEvidence,
} from './BrowserGate.ts';

function allPass(): GateEvidence[] {
  return GATE_DEFS.map((def) => ({
    gateId: def.id, evidenceRef: `fixture://${def.id}`, result: 'pass' as const,
  }));
}

describe('BrowserGate checklist', () => {
  it('has exactly the seven enumerated gates, all not-run by default', () => {
    assert.equal(GATE_DEFS.length, 7);
    const results = defaultGateResults();
    assert.equal(results.length, 7);
    assert.ok(results.every((r) => r.verdict === 'not-run' && r.note !== ''));
    assert.equal(t2ClaimAllowed(results), false);
    assert.ok(/^0\/7 gates passed/.test(gateSummary(results)));
  });

  it('T2 allowed only when all seven pass with evidence refs', () => {
    const results = evaluateGates(allPass());
    assert.equal(t2ClaimAllowed(results), true);
    assert.ok(/7\/7 gates passed/.test(gateSummary(results)));
    assert.ok(results.every((r) => r.evidenceRef !== undefined));
  });

  it('one missing gate keeps the claim blocked', () => {
    const results = evaluateGates(allPass().slice(0, 6));
    assert.equal(t2ClaimAllowed(results), false);
    assert.ok(/^6\/7 gates passed/.test(gateSummary(results)));
  });

  it('unavailable-by-platform is recorded and blocks the claim', () => {
    const evidence = allPass();
    evidence[0] = { gateId: 'g1', evidenceRef: 'probe/e1-linux', result: 'unavailable-by-platform' };
    const results = evaluateGates(evidence);
    assert.equal(results[0].verdict, 'unavailable-by-platform');
    assert.ok(/recorded finding, not a claim/.test(results[0].note));
    assert.equal(t2ClaimAllowed(results), false);
  });

  it('failed evidence reads blocked, never pass', () => {
    const results = evaluateGates([{ gateId: 'g5', evidenceRef: 'ci/red', result: 'fail' }]);
    assert.equal(results.find((r) => r.id === 'g5')?.verdict, 'blocked');
  });
});

describe('experiment legs (E1/E2)', () => {
  it('defaults are not-run; unavailable legs keep their evidence ref', () => {
    assert.ok(DEFAULT_PROBE_LEGS.every((l) => l.state === 'not-run'));
    const legs = evaluateLegs([{ id: 'e1-cdp', state: 'unavailable-by-platform', evidenceRef: 'probe/cdp-linux' }]);
    const cdp = legs.find((l) => l.id === 'e1-cdp');
    assert.equal(cdp?.state, 'unavailable-by-platform');
    assert.ok(/probe\/cdp-linux/.test(cdp?.note ?? ''));
  });
});
