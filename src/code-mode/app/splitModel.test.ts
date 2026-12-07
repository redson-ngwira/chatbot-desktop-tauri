import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  closeLeaf, findLeaf, leaves, makeLeaf, setLeafSession, splitLeaf,
  type SplitTree,
} from './splitModel.ts';

const ids = (tree: SplitTree) => leaves(tree).map((l) => l.id);

describe('splitLeaf', () => {
  it('splits a lone leaf into a row with the new leaf after it', () => {
    const tree = splitLeaf(makeLeaf('main', 's1'), 'main', 'row', makeLeaf('n1', null));
    assert.deepEqual(ids(tree), ['main', 'n1']);
    assert.equal(tree.type === 'group' && tree.dir, 'row');
  });

  it('nested split-down on a row child creates a column group', () => {
    let tree = splitLeaf(makeLeaf('main', 's1'), 'main', 'row', makeLeaf('n1', null));
    tree = splitLeaf(tree, 'n1', 'col', makeLeaf('n2', null));
    assert.deepEqual(ids(tree), ['main', 'n1', 'n2']);
    assert.equal(tree.type === 'group' && tree.dir, 'row');
    const col = tree.type === 'group' ? tree.children[1] : null;
    assert.equal(col?.type === 'group' && col.dir, 'col');
  });

  it('flattens same-direction splits into one group', () => {
    let tree = splitLeaf(makeLeaf('main', 's1'), 'main', 'row', makeLeaf('n1', null));
    tree = splitLeaf(tree, 'main', 'row', makeLeaf('n2', null));
    assert.equal(tree.type === 'group' ? tree.children.length : -1, 3);
    assert.deepEqual(ids(tree), ['main', 'n2', 'n1']);
  });

  it('returns the tree unchanged for unknown leaves', () => {
    const tree = makeLeaf('main', 's1');
    assert.equal(splitLeaf(tree, 'missing', 'row', makeLeaf('n1', null)), tree);
  });
});

describe('closeLeaf', () => {
  it('collapses a two-leaf group back to the survivor', () => {
    let tree = splitLeaf(makeLeaf('main', 's1'), 'main', 'row', makeLeaf('n1', null));
    const closed = closeLeaf(tree, 'n1');
    assert.deepEqual(ids(closed ?? makeLeaf('x', null)), ['main']);
    tree = closed ?? tree;
    assert.equal(closeLeaf(tree, 'main'), null);
  });

  it('removes a middle leaf and flattens the remainder', () => {
    let tree = splitLeaf(makeLeaf('a', 's1'), 'a', 'row', makeLeaf('b', null));
    tree = splitLeaf(tree, 'b', 'row', makeLeaf('c', null));
    const closed = closeLeaf(tree, 'b');
    assert.deepEqual(ids(closed ?? makeLeaf('x', null)), ['a', 'c']);
  });
});

describe('setLeafSession / findLeaf', () => {
  it('rebinds only the targeted leaf', () => {
    let tree = splitLeaf(makeLeaf('main', 's1'), 'main', 'row', makeLeaf('n1', null));
    tree = setLeafSession(tree, 'n1', 's2') as SplitTree;
    assert.equal(findLeaf(tree, 'n1')?.sessionId, 's2');
    assert.equal(findLeaf(tree, 'main')?.sessionId, 's1');
    assert.equal(findLeaf(tree, 'missing'), null);
  });
});
