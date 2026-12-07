// Prune fixtures (D3 phase 2, S5-2): 16 KiB model-facing cap with
// head/tail retention and the in-band marker + locator, clip order
// (tool outputs, then arguments), user/system never clipped, and
// source turns left intact. No spill store is built (F22).

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SessionTurn } from '../record/schema.ts';
import { TOOL_RESULT_CAP_BYTES } from './limits.ts';
import { clipToCap, pruneTurns } from './prune.ts';

const markerRe = /\[truncated: (\d+) bytes omitted; source ([^\]]+)\]/;

describe('clipToCap', () => {
  it('under cap: unchanged', () => {
    const result = clipToCap('short', 100, 'unknown');
    assert.equal(result.clipped, false);
    assert.equal(result.text, 'short');
  });

  it('over cap: head/tail retained, marker in-band, total within cap', () => {
    const text = `${'H'.repeat(100)}${'m'.repeat(40_000)}${'T'.repeat(100)}`;
    const result = clipToCap(text, TOOL_RESULT_CAP_BYTES, 'src/a.ts:10-20');
    assert.equal(result.clipped, true);
    const bytes = new TextEncoder().encode(result.text).length;
    assert.ok(bytes <= TOOL_RESULT_CAP_BYTES, `bytes=${bytes}`);
    assert.ok(result.text.startsWith('H'));
    assert.ok(result.text.endsWith('T'));
    const match = result.text.match(markerRe) as RegExpMatchArray;
    assert.ok(match !== null, result.text.slice(0, 200));
    assert.equal(match[2], 'src/a.ts:10-20');
    const omitted = Number(match[1]);
    const retained = bytes - new TextEncoder().encode(match[0]).length - 2;
    assert.equal(omitted, 40_200 - retained);
  });
});

describe('pruneTurns', () => {
  it('clips oversized tool output to 16 KiB with locator; source intact', () => {
    const turns: SessionTurn[] = [
      { role: 'user', content: 'hi' },
      {
        role: 'assistant',
        content: '',
        calls: [{ id: 'c1', name: 'read_file', arguments: '{"path":"a.ts"}' }],
      },
      { role: 'tool', toolId: 'c1', content: 'x'.repeat(40_000) },
    ];
    const snapshot = JSON.stringify(turns);
    const result = pruneTurns(turns, {
      wireBudgetBytes: 148_000,
      currentWireBytes: 200_000,
      locatorFor: () => 'a.ts:1-900',
    });
    assert.ok(
      new TextEncoder().encode(result.turns[2].content).length <=
        TOOL_RESULT_CAP_BYTES,
    );
    assert.ok(result.turns[2].content.includes('source a.ts:1-900'));
    assert.deepEqual(result.prunedTurnIndexes, [2]);
    assert.equal(JSON.stringify(turns), snapshot);
  });

  it('never clips user turns (bridge TurnRole has no system role)', () => {
    const turns: SessionTurn[] = [
      { role: 'user', content: 'u'.repeat(50_000) },
      { role: 'tool', toolId: 'c1', content: 't'.repeat(40_000) },
    ];
    const result = pruneTurns(turns, {
      wireBudgetBytes: 20_000,
      currentWireBytes: 200_000,
    });
    assert.equal(result.turns[0].content.length, 50_000);
    assert.ok(result.turns[1].content.length < 40_000);
  });

  it('tool outputs clip before tool arguments within the prune budget', () => {
    const args = JSON.stringify({ path: 'a', pad: 'y'.repeat(30_000) });
    const turns: SessionTurn[] = [
      {
        role: 'assistant',
        content: '',
        calls: [{ id: 'c1', name: 'read_file', arguments: args }],
      },
      { role: 'tool', toolId: 'c1', content: 'z'.repeat(40_000) },
    ];
    // Shortfall 5000 of a 20000 wire budget caps budgeted savings at
    // 5000, but the 16 KiB hard cap still applies to the tool output
    // first; arguments stay whole because savings already exceed the
    // budgeted target after the hard-cap clip.
    const result = pruneTurns(turns, {
      wireBudgetBytes: 20_000,
      currentWireBytes: 25_000,
    });
    assert.equal(result.turns[0].calls?.[0].arguments, args);
    assert.ok(result.turns[1].content.includes('[truncated:'));
    assert.ok(result.savingsBytes >= result.targetSavingsBytes);
  });

  it('arguments clip when tool outputs are small and headroom is needed', () => {
    const args = JSON.stringify({ query: 'y'.repeat(30_000) });
    const turns: SessionTurn[] = [
      {
        role: 'assistant',
        content: '',
        calls: [{ id: 'c1', name: 'search_files', arguments: args }],
      },
      { role: 'tool', toolId: 'c1', content: 'small result' },
    ];
    const result = pruneTurns(turns, {
      wireBudgetBytes: 10_000,
      currentWireBytes: 60_000,
    });
    assert.ok(result.turns[0].calls?.[0].arguments.includes('[truncated:'));
    assert.ok(result.turns[0].calls?.[0].arguments.includes('source tool-argument:c1'));
    assert.equal(result.turns[1].content, 'small result');
  });

  it('nothing over cap and no shortfall: turns pass through equal', () => {
    const turns: SessionTurn[] = [{ role: 'tool', toolId: 'c', content: 'ok' }];
    const result = pruneTurns(turns, {
      wireBudgetBytes: 148_000,
      currentWireBytes: 100,
    });
    assert.deepEqual(result.turns, turns);
    assert.equal(result.savingsBytes, 0);
  });
});
