// Pure hunk splitting + staging delegation over a fake invoker.
// No live host: the `code_stage_hunks` alignment with the Rust-side
// record-diff split is only provable live (see the module note).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  clearPathDecisions, hunkHeader, hunkRanges, splitHunk, stageHunksTargets, stageSelectedHunks,
} from './hunkSplit.ts';
import { resetProjectRootCache } from './projectScope.ts';
import type { ChangeFile, HunkLine } from './paneModel.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';

const ctx = (text: string): HunkLine => ({ kind: 'ctx', text });
const add = (text: string): HunkLine => ({ kind: 'add', text });
const del = (text: string): HunkLine => ({ kind: 'del', text });

function numbered(lines: HunkLine[]): HunkLine[] {
  let oldNo = 0;
  let newNo = 0;
  return lines.map((line) => {
    if (line.kind === 'del') { oldNo += 1; return { ...line, oldNo }; }
    newNo += 1;
    if (line.kind === 'add') return { ...line, newNo };
    oldNo += 1;
    return { ...line, oldNo, newNo };
  });
}

describe('hunkRanges / hunkHeader', () => {
  it('groups nearby changes into one range with 3 context lines', () => {
    const lines = numbered([ctx('a'), ctx('b'), ctx('c'), ctx('d'), add('X'), ctx('e'), del('f'), ctx('g')]);
    assert.deepEqual(hunkRanges(lines), [[1, 8]]);
  });

  it('splits when more than 2*context unchanged lines separate changes', () => {
    const lines = numbered([
      add('X'), ctx('1'), ctx('2'), ctx('3'), ctx('4'), ctx('5'), ctx('6'), ctx('7'), add('Y'),
    ]);
    const ranges = hunkRanges(lines);
    assert.equal(ranges.length, 2);
    assert.deepEqual(ranges[0], [0, 4]); // add + 3 context
    assert.deepEqual(ranges[1], [5, 9]); // 3 context + add
  });

  it('keeps an all-context file as one range; empty stays empty', () => {
    assert.deepEqual(hunkRanges([ctx('a'), ctx('b')]), [[0, 2]]);
    assert.deepEqual(hunkRanges([]), []);
  });

  it('formats unified headers from line numbers and kinds', () => {
    const lines = numbered([ctx('a'), del('b'), add('c'), ctx('d')]);
    assert.equal(hunkHeader(lines), '@@ -1,3 +1,3 @@');
    assert.equal(hunkHeader([]), '@@ -0,0 +0,0 @@');
  });
});

describe('splitHunk', () => {
  it('splits separated groups with #i ids and headers; single group keeps its id', () => {
    const lines = numbered([
      add('X'), ctx('1'), ctx('2'), ctx('3'), ctx('4'), ctx('5'), ctx('6'), ctx('7'), add('Y'),
    ]);
    const parts = splitHunk({ id: 'live:a.ts', header: '', lines });
    assert.deepEqual(parts.map((p) => p.id), ['live:a.ts#0', 'live:a.ts#1']);
    assert.ok(parts.every((p) => p.header.startsWith('@@')));
    const single = splitHunk({ id: 'h1', header: '', lines: numbered([ctx('a'), add('b')]) });
    assert.equal(single.length, 1);
    assert.equal(single[0]?.id, 'h1');
    assert.equal(single[0]?.header, '@@ -1,1 +1,2 @@');
  });

  it('passes already-headed fixture hunks through untouched', () => {
    const hunk = { id: 'f1', header: '@@ -1,2 +1,2 @@', lines: numbered([add('x'), add('y')]) };
    assert.deepEqual(splitHunk(hunk), [hunk]);
  });
});

function file(path: string, hunks: ChangeFile['hunks'], record?: { recordId: string; revision: number }): ChangeFile {
  return { path, hunks, ...record };
}

describe('stageHunksTargets + clearPathDecisions', () => {
  const files: ChangeFile[] = [
    file('a.ts', [{ id: 'h0', header: '', lines: [] }, { id: 'h1', header: '', lines: [] }], { recordId: 'r-a', revision: 3 }),
    file('b.ts', [{ id: 'h2', header: '', lines: [] }]), // no record: never stages
    file('c.ts', [{ id: 'h3', header: '', lines: [] }], { recordId: 'r-c', revision: 1 }),
  ];

  it('keeps accepted indices only; skips record-less and undecided files', () => {
    const decisions = { h0: 'accepted' as const, h1: 'rejected' as const, h2: 'accepted' as const };
    assert.deepEqual(stageHunksTargets(files, decisions), [
      { path: 'a.ts', recordId: 'r-a', revision: 3, keepHunks: [0] },
    ]);
    // Pending hunks are NOT kept (kept = accepted only).
    assert.deepEqual(stageHunksTargets(files, { h3: 'pending' }), []);
  });

  it('clears decisions for staged paths only', () => {
    const decisions = { h0: 'accepted' as const, h3: 'accepted' as const };
    assert.deepEqual(clearPathDecisions(decisions, files, ['a.ts']), { h3: 'accepted' });
  });
});

describe('stageSelectedHunks (fake invoker)', () => {
  it('forwards code_stage_hunks per target and continues past failures', async () => {
    resetProjectRootCache();
    const calls: string[] = [];
    const invoke: BridgeInvoke = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
      calls.push(command);
      if (command === 'code_stage_hunks' && args?.id === 'r-bad') throw new Error('stale revision');
      return { id: args?.id, revision: 4 } as T;
    };
    const outcome = await stageSelectedHunks(
      [
        { path: 'a.ts', recordId: 'r-a', revision: 3, keepHunks: [0, 2] },
        { path: 'b.ts', recordId: 'r-bad', revision: 1, keepHunks: [0] },
      ],
      { account: 'acct', root: '/proj' },
      invoke,
    );
    assert.deepEqual(outcome.donePaths, ['a.ts']);
    assert.deepEqual(outcome.failures, [{ path: 'b.ts', error: 'stale revision' }]);
    assert.deepEqual(calls, ['code_stage_hunks', 'code_stage_hunks']);
  });
});
