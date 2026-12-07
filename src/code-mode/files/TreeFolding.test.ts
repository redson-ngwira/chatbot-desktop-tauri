// Tree folding model (F-23/F-24/F-04): single-child chain fold,
// sticky ancestors, reveal expansion, max-two marks.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ancestorPaths, applyMark, detectFoldChain, expandedForReveal,
  flattenTree, revealRowIndex, stickyAncestors, type TreeEntryLike,
} from './TreeFolding.ts';

const file = (path: string): TreeEntryLike => ({ path, kind: 'file' });
const dir = (path: string): TreeEntryLike => ({ path, kind: 'directory' });

const chainChildren = {
  '': [dir('a'), file('top.ts')],
  a: [dir('a/b')],
  'a/b': [dir('a/b/c')],
  'a/b/c': [file('a/b/c/deep.ts'), file('a/b/c/other.ts')],
};

describe('single-child folding (F-23a)', () => {
  it('detects a ≥3-deep single-child chain', () => {
    assert.deepEqual(detectFoldChain(chainChildren, 'a'), ['a', 'a/b', 'a/b/c']);
  });

  it('stops at branching or unloaded levels', () => {
    assert.equal(detectFoldChain({ '': [dir('a'), dir('b')] }, 'a'), null);
    assert.equal(detectFoldChain({ '': [dir('a')], a: [dir('a/b')] }, 'a')?.length, 2);
    const branching = { '': [file('x.ts')], 'x': [file('a'), file('b')] };
    assert.equal(detectFoldChain(branching, 'x'), null);
  });

  it('renders one folded row and expands in place to the deepest children', () => {
    const folds = new Map([['a', ['a', 'a/b', 'a/b/c']]]);
    const collapsed = flattenTree(chainChildren, new Set(), folds);
    assert.deepEqual(collapsed.map((r) => r.label), ['a/b/c', 'top.ts']);
    assert.equal(collapsed[0]?.folded, true);
    assert.equal(collapsed[0]?.entryPath, 'a/b/c');

    const open = flattenTree(chainChildren, new Set(['a/b/c']), folds);
    assert.deepEqual(open.map((r) => r.label), ['a/b/c', 'deep.ts', 'other.ts', 'top.ts']);
    assert.equal(open[0]?.expanded, true);
    assert.equal(open[1]?.depth, 1);
  });
});

describe('sticky ancestors (F-23b)', () => {
  it('pins ancestors of the first visible row, including folded rows', () => {
    const children = {
      '': [dir('src')],
      src: [dir('src/deep'), file('src/mid.ts')],
      'src/deep': [file('src/deep/x.ts'), file('src/deep/y.ts')],
    };
    const rows = flattenTree(children, new Set(['src', 'src/deep']));
    // rows: src, src/deep, x, y, mid
    const sticky = stickyAncestors(rows, 2);
    assert.deepEqual(sticky.map((r) => r.path), ['src', 'src/deep']);
    assert.deepEqual(stickyAncestors(rows, 0), []);
  });

  it('counts a folded chain row as ancestor of its segment descendants', () => {
    const children = {
      '': [dir('a')],
      a: [dir('a/b')],
      'a/b': [file('a/b/only.ts')],
    };
    const folds = new Map([['a', ['a', 'a/b']]]);
    const rows = flattenTree(children, new Set(['a/b']), folds);
    // rows: a/b/c folded? chain a->a/b ; then only.ts
    const sticky = stickyAncestors(rows, 1);
    assert.deepEqual(sticky.map((r) => r.path), ['a']);
  });
});

describe('reveal math (F-04)', () => {
  it('expands every ancestor', () => {
    const next = expandedForReveal(new Set(['keep']), 'a/b/c/deep.ts');
    assert.deepEqual([...next].sort(), ['a', 'a/b', 'a/b/c', 'keep']);
    assert.deepEqual(ancestorPaths('a/b/c/deep.ts'), ['a', 'a/b', 'a/b/c']);
    assert.deepEqual(ancestorPaths('top.ts'), []);
  });

  it('locates rows inside folded chains', () => {
    const folds = new Map([['a', ['a', 'a/b', 'a/b/c']]]);
    const rows = flattenTree(chainChildren, new Set(['a/b/c']), folds);
    assert.equal(revealRowIndex(rows, 'a/b/c/deep.ts'), 1);
    assert.equal(revealRowIndex(rows, 'a/b'), 0);
    assert.equal(revealRowIndex(rows, 'nope.ts'), -1);
  });
});

describe('compare marks (F-24)', () => {
  it('holds at most two; the third replaces the oldest with a notice', () => {
    assert.deepEqual(applyMark([], 'a.ts'), { marks: ['a.ts'], replaced: null });
    assert.deepEqual(applyMark(['a.ts'], 'b.ts'), { marks: ['a.ts', 'b.ts'], replaced: null });
    assert.deepEqual(applyMark(['a.ts', 'b.ts'], 'c.ts'), { marks: ['b.ts', 'c.ts'], replaced: 'a.ts' });
  });

  it('unmarks on second toggle', () => {
    assert.deepEqual(applyMark(['a.ts', 'b.ts'], 'a.ts'), { marks: ['b.ts'], replaced: null });
  });
});
