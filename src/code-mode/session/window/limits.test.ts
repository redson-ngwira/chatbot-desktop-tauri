// Budget arithmetic fixtures (D3/G-54/G-55/G-57, A-04): exact
// overhead/promptBytes numbers, sub-caps, 95/90/80% boundaries, and
// the absent-input+present-window guard never using the fallback.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TRANSPORT_MAX_ENTRIES,
  TRANSPORT_PROMPT_BYTES,
  TRANSPORT_WIRE_BYTES,
  anchorCapBytes,
  checkpointArchiveCapBytes,
  deriveEffectiveBudgets,
  evidenceCapBytes,
  outputReserveTokens,
  pruneBudgetBytes,
  softTriggerBytes,
} from './limits.ts';

const framing = { sourceBytes: 1_000, directoryBytes: 200 }; // overhead 4400

describe('deriveEffectiveBudgets (D3 arithmetic)', () => {
  it('overhead = 3200 + source + directory; wire = min(148k, tokens*3 - overhead)', () => {
    const budgets = deriveEffectiveBudgets({ codingInputTokens: 10_000 }, framing);
    assert.equal(budgets.overheadBytes, 4_400);
    assert.equal(budgets.wireBytes, 25_600);
    assert.equal(budgets.tokenSource, 'codingInputTokens');
    assert.equal(budgets.usableTokens, 10_000);
    assert.equal(budgets.compactTokens, 9_000);
  });

  it('promptBytes = min(60000, floor(55% of wire))', () => {
    const budgets = deriveEffectiveBudgets({ codingInputTokens: 10_000 }, framing);
    assert.equal(budgets.promptBytes, 14_080);
    const huge = deriveEffectiveBudgets({ codingInputTokens: 100_000 }, framing);
    assert.equal(huge.wireBytes, TRANSPORT_WIRE_BYTES);
    assert.equal(huge.promptBytes, TRANSPORT_PROMPT_BYTES);
  });

  it('absent input + present window: 95% derate minus reserve, never fallback', () => {
    const budgets = deriveEffectiveBudgets({ contextWindow: 20_000 }, framing);
    assert.equal(budgets.tokenSource, 'derivedWindow');
    assert.equal(budgets.outputReserveTokens, 5_000);
    assert.equal(budgets.usableTokens, 14_000); // 19000 - 5000
    assert.equal(budgets.compactTokens, 18_000); // 90% boundary
    assert.equal(budgets.wireBytes, 37_600); // 14000*3 - 4400, below 148k
    assert.ok(budgets.wireBytes < TRANSPORT_WIRE_BYTES);
    assert.equal(budgets.promptBytes, 20_680);
  });

  it('maxContextWindow beats contextWindow; stated output reserve wins', () => {
    const budgets = deriveEffectiveBudgets(
      { contextWindow: 999_999, maxContextWindow: 10_000, maxOutputTokens: 1_000 },
      framing,
    );
    assert.equal(budgets.outputReserveTokens, 1_000);
    assert.equal(budgets.usableTokens, 8_500); // 9500 - 1000
    assert.equal(budgets.compactTokens, 9_000);
    assert.equal(budgets.wireBytes, 21_100); // 8500*3 - 4400
  });

  it('no window facts at all: transport fallback with null token fields', () => {
    const budgets = deriveEffectiveBudgets({}, framing);
    assert.equal(budgets.tokenSource, 'transportFallback');
    assert.equal(budgets.wireBytes, 148_000);
    assert.equal(budgets.usableTokens, null);
    assert.equal(budgets.maxEntries, TRANSPORT_MAX_ENTRIES);
  });

  it('output reserve clamp(window/4, 256, 8192)', () => {
    assert.equal(outputReserveTokens(400), 256);
    assert.equal(outputReserveTokens(20_000), 5_000);
    assert.equal(outputReserveTokens(100_000), 8_192);
    assert.equal(outputReserveTokens(20_000, 777), 777);
  });
});

describe('sub-caps and triggers (exact boundaries)', () => {
  it('soft trigger is 80% of the effective wire budget', () => {
    assert.equal(softTriggerBytes(100_000), 80_000);
    assert.equal(softTriggerBytes(148_000), 118_400);
  });

  it('anchor cap: 2000 B ceiling and 7% sub-cap, whichever smaller', () => {
    assert.equal(anchorCapBytes(148_000), 2_000);
    assert.equal(anchorCapBytes(10_000), 700);
  });

  it('checkpoint archive cap: 34000 total and 18% sub-cap', () => {
    assert.equal(checkpointArchiveCapBytes(148_000), 26_640);
    assert.equal(checkpointArchiveCapBytes(100_000), 18_000);
    assert.equal(checkpointArchiveCapBytes(1_000_000), 34_000);
  });

  it('evidence cap clamp(wire/4, 2048, 8192)', () => {
    assert.equal(evidenceCapBytes(148_000), 8_192);
    assert.equal(evidenceCapBytes(10_000), 2_500);
    assert.equal(evidenceCapBytes(4_000), 2_048);
  });

  it('prune budget: smaller of 25% wire and the headroom shortfall', () => {
    assert.equal(pruneBudgetBytes(100_000, 999_999), 25_000);
    assert.equal(pruneBudgetBytes(100_000, 10_000), 10_000);
    assert.equal(pruneBudgetBytes(148_000, 0), 0);
  });
});
