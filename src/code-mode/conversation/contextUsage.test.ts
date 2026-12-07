// contextUsage fixtures (C-37/B13): provider-exact % drives the
// bar, heuristic breakdown labelled estimate, locale-grouped
// counts, tray section order, no cost figure anywhere.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CONTEXT_SECTIONS, donutSegments, formatContextUsage, formatPercent,
  formatTokenCount,
} from './contextUsage.ts';
const match_ = (v: string, re: RegExp): void => assert.ok(re.test(v));

describe('formatContextUsage (C-37)', () => {
  it('provider-exact % drives the bar when present', () => {
    const view = formatContextUsage({
      exactTokensUsed: 40_000, exactWindowTokens: 100_000,
      breakdown: { System: 1000, Conversation: 5000 },
      heuristicWindowTokens: 90_000,
    }, 'en-US');
    assert.equal(view.percentBasis, 'exact');
    assert.equal(view.percentLabel, '40%');
    assert.equal(view.barPercent, 40);
    assert.equal(view.totalTokens, 40_000);
    assert.equal(view.totalFormatted, '40,000');
    assert.equal(view.totalBasis, 'exact');
  });

  it('heuristic-only usage is labelled estimate', () => {
    const view = formatContextUsage({
      breakdown: { System: 1000, Tools: 2000, Conversation: 7000 },
      heuristicWindowTokens: 20_000,
    }, 'en-US');
    assert.equal(view.percentBasis, 'estimate');
    assert.equal(view.percentLabel, '50%');
    assert.equal(view.totalBasis, 'estimate');
    assert.ok(view.rows.every((r) => r.basis === 'estimate'));
    match_(view.note, /Estimated/);
  });

  it('rows follow the canonical tray order and are locale-grouped', () => {
    const view = formatContextUsage({
      breakdown: { Conversation: 1234567, System: 42, MCP: 900 },
    }, 'en-US');
    assert.deepEqual(view.rows.map((r) => r.section),
      ['System', 'MCP', 'Conversation']);
    assert.equal(view.rows[2].formatted, '1,234,567');
    assert.equal(view.rows[0].formatted, '42');
  });

  it('no exact and no breakdown → unavailable, bar at zero', () => {
    const view = formatContextUsage({}, 'en-US');
    assert.equal(view.percentBasis, 'none');
    assert.equal(view.percentLabel, null);
    assert.equal(view.barPercent, 0);
    assert.equal(view.totalTokens, null);
    match_(view.note, /unavailable/);
  });

  it('no cost field exists in the view (B13 grep leg)', () => {
    const view = formatContextUsage({
      exactTokensUsed: 5, exactWindowTokens: 10,
      breakdown: { System: 1 },
    });
    const keys = Object.keys(view).join(' ');
    assert.ok(!/cost|price|usd/i.test(keys));
    assert.ok(!/cost|price/i.test(JSON.stringify(view)));
  });

  it('canonical sections are exactly the C-37 tray order', () => {
    assert.deepEqual([...CONTEXT_SECTIONS], [
      'System', 'Tools', 'Rules', 'Skills', 'MCP', 'Subagents',
      'Summarized', 'Conversation',
    ]);
  });
});

describe('formatters + donut segments', () => {
  it('percent formatting trims whole values', () => {
    assert.equal(formatPercent(40), '40%');
    assert.equal(formatPercent(42.5), '42.5%');
    assert.equal(formatPercent(150), '100%');
    assert.equal(formatPercent(-3), '0%');
  });

  it('token counts group for the given locale', () => {
    assert.equal(formatTokenCount(1_234_567, 'en-US'), '1,234,567');
    assert.equal(formatTokenCount(0, 'en-US'), '0');
  });

  it('donut segments split by window and by used total', () => {
    const view = formatContextUsage({
      breakdown: { System: 1000, Conversation: 3000 },
    });
    const segs = donutSegments(view.rows, 8000);
    assert.equal(segs.length, 2);
    assert.equal(segs[0].fractionOfWindow, 0.125);
    assert.equal(segs[1].fractionOfUsed, 0.75);
    assert.equal(segs[0].fractionOfUsed, 0.25);
  });
});
