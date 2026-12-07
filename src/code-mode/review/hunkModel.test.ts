// Pure hunk derivation fixtures (R-01/X-17): scattered multi-hunk,
// 3-line context, insertions (null old side), CRLF normalisation,
// empty net, binary, malformed fallback, emphasis degrade, caps.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  capHunksForRender, deriveHunks, summarizeHunks,
} from './hunkModel.ts';

const lines = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `line ${from + i}`);

describe('hunk derivation (R-01)', () => {
  it('derives scattered multi-hunk edits with 3 context lines each', () => {
    const before = [...lines(1, 30)].join('\n');
    const afterLines = [...lines(1, 30)];
    afterLines[2] = 'line 3 changed';
    afterLines[25] = 'line 26 changed';
    const derived = deriveHunks(before, afterLines.join('\n'));
    assert.equal(derived.hunks.length, 2);
    assert.equal(derived.addedLines, 2);
    assert.equal(derived.deletedLines, 2);
    assert.equal(derived.hunks[0]?.oldStart, 1);
    // 2 leading (file start) + 3 trailing context lines around line 3.
    assert.equal(derived.hunks[0]?.lines.filter((l) => l.kind === 'context').length, 5);
    assert.equal(derived.hunks[1]?.oldStart, 23);
    assert.equal(summarizeHunks(derived), '+2 −2 in 2 hunks');
  });

  it('marks insertions with a null old line number and deletions null new', () => {
    const inserted = deriveHunks('a\nb\n', 'a\nx\nb\n');
    const add = inserted.hunks[0]?.lines.find((l) => l.kind === 'add');
    assert.equal(add?.oldLineNo, null);
    assert.equal(add?.newLineNo, 2);
    const deleted = deriveHunks('a\nx\nb\n', 'a\nb\n');
    const del = deleted.hunks[0]?.lines.find((l) => l.kind === 'del');
    assert.equal(del?.newLineNo, null);
    assert.equal(del?.oldLineNo, 2);
  });

  it('creates (null before) are all additions; deletes (null after) all deletions', () => {
    const created = deriveHunks(null, 'one\ntwo\n');
    assert.equal(created.addedLines, 2);
    assert.equal(created.hunks[0]?.oldCount, 0);
    const gone = deriveHunks('one\ntwo\n', null);
    assert.equal(gone.deletedLines, 2);
    assert.equal(gone.hunks[0]?.newCount, 0);
  });

  it('normalises CRLF so line-ending-only churn derives empty', () => {
    assert.equal(deriveHunks('a\r\nb\r\n', 'a\nb\n').empty, true);
    const changed = deriveHunks('a\r\nb\r\n', 'a\r\nc\r\n');
    assert.equal(changed.empty, false);
    assert.equal(changed.deletedLines, 1);
    assert.equal(changed.addedLines, 1);
    assert.equal(changed.hunks[0]?.lines.find((l) => l.kind === 'add')?.text, 'c');
  });

  it('empty nets and identical texts derive no hunks', () => {
    assert.equal(deriveHunks('same\n', 'same\n').empty, true);
    assert.equal(deriveHunks(null, null).empty, true);
    assert.equal(deriveHunks('', '').empty, true);
  });

  it('binary sides derive a named binary result, never hunks', () => {
    const derived = deriveHunks('a\0b', 'a\0c');
    assert.equal(derived.binary, true);
    assert.equal(derived.hunks.length, 0);
    assert.equal(summarizeHunks(derived), 'binary — no text diff');
  });

  it('malformed inputs fall back whole-file and never throw', () => {
    const weird = deriveHunks(42 as unknown as string, ['x'] as unknown as string);
    assert.equal(weird.malformed, true);
    assert.equal(weird.fallback, 'whole-file');
    assert.ok(weird.hunks.length >= 1);
    const undef = deriveHunks(undefined as unknown as string, 'a\n');
    assert.equal(undef.malformed, true);
  });

  it('attaches intraline emphasis only inside the budget, dropping it first past 500 changed lines', () => {
    const small = deriveHunks('const total = price * count;\n', 'const total = price * quantity;\n');
    const add = small.hunks[0]?.lines.find((l) => l.kind === 'add');
    const del = small.hunks[0]?.lines.find((l) => l.kind === 'del');
    assert.ok(add?.emphasis !== undefined && del?.emphasis !== undefined);
    assert.equal(add?.text.slice(add.emphasis?.start, add.emphasis?.end), 'quantity');
    assert.equal(small.emphasisDropped, false);

    const bigBefore = lines(1, 600).join('\n');
    const bigAfter = lines(1, 600).map((l) => `${l} edited`).join('\n');
    const big = deriveHunks(bigBefore, bigAfter);
    assert.equal(big.emphasisDropped, true);
    assert.ok(big.hunks.length > 0);
    assert.ok(big.hunks.every((h) => h.lines.every((l) => l.emphasis === undefined)));
  });

  it('caps rendering UI-side only; derivation itself stays whole', () => {
    const before = lines(1, 800).join('\n');
    const after = lines(1, 800).map((l, i) => (i % 10 === 0 ? `${l} x` : l)).join('\n');
    const derived = deriveHunks(before, after);
    const total = derived.hunks.reduce((n, h) => n + h.lines.length, 0);
    const capped = capHunksForRender(derived.hunks, 500);
    assert.equal(capped.capped, true);
    assert.equal(capped.renderedLines, 500);
    assert.equal(capped.droppedLines, total - 500);
    assert.equal(capHunksForRender(derived.hunks, 100_000).capped, false);
  });
});
