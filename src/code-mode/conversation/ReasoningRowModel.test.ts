// C-30 reasoning model: landed B-C15 string shape + spec object
// shape, first/latest line derivation, backend-gated absence,
// visibility separate from effort.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  collapsedReasoningText, normalizeReasoning,
} from './ReasoningRowModel.ts';
const match_ = (v: string, re: RegExp): void => assert.ok(re.test(v));

describe('normalizeReasoning (C-30)', () => {
  it('absent/empty field = no row (backend-gated honestly)', () => {
    assert.equal(normalizeReasoning(undefined), null);
    assert.equal(normalizeReasoning(null), null);
    assert.equal(normalizeReasoning(''), null);
    assert.equal(normalizeReasoning('  \n  '), null);
    assert.equal(normalizeReasoning({}), null);
  });

  it('landed string shape: first line summary, last line latest, full expand', () => {
    const n = normalizeReasoning('thinking about the diff\nchecking tests\n almost done')!;
    assert.equal(n.summary, 'thinking about the diff');
    assert.equal(n.latestLine, 'almost done');
    match_(n.fullText, /checking tests/);
    assert.equal(n.state, 'done');
    assert.equal(collapsedReasoningText(n), 'thinking about the diff');
  });

  it('running shows the latest line collapsed + running state', () => {
    const n = normalizeReasoning('one\ntwo\nthree', { running: true })!;
    assert.equal(n.state, 'running');
    assert.equal(collapsedReasoningText(n), 'three');
  });

  it('spec object shape uses its own summary/text/state verbatim', () => {
    const n = normalizeReasoning({ summary: 'Plan made', text: 'full\ndetail', state: 'running' })!;
    assert.equal(n.summary, 'Plan made');
    assert.equal(n.fullText, 'full\ndetail');
    assert.equal(n.latestLine, 'detail');
    assert.equal(n.state, 'running');
  });

  it('visibility toggle hides rows without touching any effort state', () => {
    assert.equal(normalizeReasoning('some reasoning', { visible: false }), null);
    assert.ok(normalizeReasoning('some reasoning', { visible: true }) !== null);
    assert.ok(normalizeReasoning('some reasoning') !== null);
  });
});
