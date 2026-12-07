// historySearch fixtures (C-20/C-41): Ctrl+R state machine —
// byte-exact restore on Esc/Ctrl+C, accept-to-edit (never execute),
// preview semantics; inline ↑/↓ recall boundary rules.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  acceptHistorySearch, cancelHistorySearch, filterHistory,
  freshRecall, moveHistorySelection, openHistorySearch, previewOf,
  recallNewer, recallOlder, setHistoryQuery, shouldRecall,
} from './historySearch.ts';

const history = ['fix parser', 'add tests', 'fix login bug'];

describe('Ctrl+R search machine (C-41)', () => {
  it('open saves the draft exactly; preview is the newest prompt', () => {
    const s = openHistorySearch('my draft', 4, history);
    assert.equal(s.savedDraft, 'my draft');
    assert.equal(previewOf(s), 'fix login bug');
  });

  it('typing/pasting edits the query and re-filters newest-first', () => {
    const s0 = openHistorySearch('', 0, history);
    const s1 = setHistoryQuery(s0, 'fix');
    assert.deepEqual(s1.matches, ['fix login bug', 'fix parser']);
    assert.equal(s1.index, 0);
    const s2 = setHistoryQuery(s1, 'zzz');
    assert.deepEqual(s2.matches, []);
    assert.equal(previewOf(s2), null);
  });

  it('selection movement clamps at both ends', () => {
    const s0 = setHistoryQuery(openHistorySearch('', 0, history), 'fix');
    const down = moveHistorySelection(s0, 1);
    assert.equal(down.index, 1);
    assert.equal(moveHistorySelection(down, 1).index, 1);
    assert.equal(moveHistorySelection(down, -5).index, 0);
  });

  it('Enter accepts to editable text with caret at end — never executes', () => {
    const s0 = setHistoryQuery(openHistorySearch('draft', 2, history), 'tests');
    const r = acceptHistorySearch(s0);
    assert.equal(r.text, 'add tests');
    assert.equal(r.caret, 'add tests'.length);
    assert.equal(r.state.open, false);
  });

  it('Enter with no match stays open and accepts nothing', () => {
    const s0 = setHistoryQuery(openHistorySearch('draft', 2, history), 'nope');
    const r = acceptHistorySearch(s0);
    assert.equal(r.text, null);
    assert.equal(r.state.open, true);
  });

  it('Esc/Ctrl+C restores the pre-search draft byte-exact with caret', () => {
    const draft = 'exact  draft\nwith lines ';
    const s0 = openHistorySearch(draft, 7, history);
    const moved = moveHistorySelection(setHistoryQuery(s0, 'fix'), 1);
    const r = cancelHistorySearch(moved);
    assert.equal(r.text, draft);
    assert.equal(r.caret, 7);
    assert.equal(r.state.open, false);
  });
});

describe('inline recall (C-20)', () => {
  it('older walks back, newer restores the draft echo exactly', () => {
    let recall = freshRecall(history);
    let r = recallOlder(recall, 'live draft');
    assert.equal(r.text, 'fix login bug');
    recall = r.recall;
    r = recallOlder(recall, r.text);
    assert.equal(r.text, 'add tests');
    recall = r.recall;
    r = recallNewer(recall, r.text);
    assert.equal(r.text, 'fix login bug');
    r = recallNewer(r.recall, r.text);
    assert.equal(r.text, 'live draft');
    assert.equal(r.recall.index, null);
  });

  it('editing a recall never corrupts the stored entry', () => {
    const stored = [...history];
    const recall = freshRecall(stored);
    const r = recallOlder(recall, '');
    const edited = `${r.text} edited`;
    assert.notEqual(edited, stored[2]);
    assert.deepEqual(stored, history);
    // Recall reads still return the pristine stored strings.
    assert.equal(recallOlder(freshRecall(stored), '').text, 'fix login bug');
  });

  it('boundary geometry: first-line ↑, last-line ↓, mid-buffer arrows edit', () => {
    assert.equal(shouldRecall({ key: 'ArrowUp', text: '', caret: 0 }), true);
    assert.equal(shouldRecall({ key: 'ArrowUp', text: 'ab\ncd', caret: 1 }), true);
    assert.equal(shouldRecall({ key: 'ArrowUp', text: 'ab\ncd', caret: 4 }), false);
    assert.equal(shouldRecall({ key: 'ArrowDown', text: 'ab\ncd', caret: 4 }), true);
    assert.equal(shouldRecall({ key: 'ArrowDown', text: 'ab\ncd', caret: 1 }), false);
  });

  it('filterHistory is case-insensitive and empty query lists all', () => {
    assert.deepEqual(filterHistory(history, 'FIX'), ['fix login bug', 'fix parser']);
    assert.equal(filterHistory(history, '').length, 3);
  });
});
