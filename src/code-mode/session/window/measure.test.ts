// Measure fixtures (D3 phase 1, S5-1, C6-2/C6-3): group counting,
// budget status fields, latest-step-too-large checked branch, and
// the phase decision. Token estimates use the adopted bytes/3 rule
// plus the media term (MC-3).

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SessionTurn } from '../record/schema.ts';
import { deriveEffectiveBudgets } from './limits.ts';
import { budgetStatus, groupTurns, windowPhaseDecision } from './measure.ts';

function batchTurns(): SessionTurn[] {
  return [
    { role: 'user', content: 'hi' },
    {
      role: 'assistant',
      content: '',
      calls: [{ id: 'c1', name: 'read_file', arguments: '{"path":"a"}' }],
    },
    { role: 'tool', toolId: 'c1', content: 'file bytes' },
    { role: 'assistant', content: 'done' },
  ];
}

describe('groupTurns (G-57 entries)', () => {
  it('assistant + following tool turns form one atomic batch entry', () => {
    const groups = groupTurns(batchTurns());
    assert.equal(groups.length, 3);
    assert.deepEqual(groups[1], { startIndex: 1, endIndex: 3, kind: 'batch' });
    assert.equal(groups[0].kind, 'single');
    assert.equal(groups[2].kind, 'single');
  });

  it('orphan tool turn is its own entry; empty list has none', () => {
    assert.equal(groupTurns([{ role: 'tool', content: 'x' }]).length, 1);
    assert.equal(groupTurns([]).length, 0);
  });
});

describe('budgetStatus (S5-1)', () => {
  it('counts entries/bytes, flags soft trigger and headroom', () => {
    const budgets = deriveEffectiveBudgets(
      { codingInputTokens: 50_000 },
      { sourceBytes: 0, directoryBytes: 0 },
    );
    const small = budgetStatus(batchTurns(), budgets);
    assert.equal(small.entries, 3);
    assert.equal(small.entryBytes.length, 3);
    assert.equal(
      small.wireBytes,
      small.entryBytes.reduce((a, b) => a + b, 0),
    );
    assert.equal(small.overSoftTrigger, false);
    assert.equal(small.overWireBudget, false);
    assert.equal(small.headroomBytes, budgets.wireBytes - small.wireBytes);
    assert.ok(small.promptBytes > 0);
    assert.equal(small.latestStepTooLarge, false);

    const huge: SessionTurn[] = [
      { role: 'tool', toolId: 'c', content: 'x'.repeat(200_000) },
    ];
    const big = budgetStatus(huge, budgets);
    assert.equal(big.overSoftTrigger, true);
    assert.equal(big.overWireBudget, true);
  });

  it('latest-step-too-large is a checked branch when the last entry busts wire', () => {
    const budgets = deriveEffectiveBudgets(
      { codingInputTokens: 2_000 },
      { sourceBytes: 0, directoryBytes: 0 },
    );
    assert.equal(budgets.wireBytes, 2_800);
    const status = budgetStatus(
      [{ role: 'user', content: 'u'.repeat(5_000) }],
      budgets,
    );
    assert.equal(status.latestStepTooLarge, true);
    assert.equal(status.latestEntryBytes > budgets.wireBytes, true);
  });

  it('estimatedTokens = ceil(wire/3) + media term', () => {
    const budgets = deriveEffectiveBudgets(
      {},
      { sourceBytes: 0, directoryBytes: 0 },
    );
    const status = budgetStatus(batchTurns(), budgets, { mediaTokens: 7 });
    assert.equal(
      status.estimatedTokens,
      Math.ceil(status.wireBytes / 3) + 7,
    );
  });

  it('phase decision runs prune/checkpoint/synthesis past the soft trigger', () => {
    const budgets = deriveEffectiveBudgets(
      { codingInputTokens: 2_000 },
      { sourceBytes: 0, directoryBytes: 0 },
    );
    const over = budgetStatus(
      [{ role: 'user', content: 'u'.repeat(9_000) }],
      budgets,
    );
    assert.deepEqual(windowPhaseDecision(over), {
      prune: true,
      checkpoint: true,
      synthesisCandidate: true,
    });
    const under = budgetStatus([{ role: 'user', content: 'hi' }], budgets);
    assert.deepEqual(windowPhaseDecision(under), {
      prune: false,
      checkpoint: false,
      synthesisCandidate: false,
    });
  });
});
