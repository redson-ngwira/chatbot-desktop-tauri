// Editor dirty-guard logic (F-06/F-07/F-22): dirty first, 64 KiB
// limit named whole, close confirm, conflict derivation, selection
// scope text.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyStageSuccess, decideCloseGuard, decideStage, deriveConflict,
  deriveEditorState, EDITOR_MAX_BYTES, lineColAt, selectionScopeText,
} from './stageModel.ts';

describe('stage gate (F-06/B4)', () => {
  it('refuses a clean buffer as no-changes', () => {
    const decision = decideStage('hello\n', 'hello\n');
    assert.deepEqual(decision.allowed, false);
    assert.equal(decision.allowed === false && decision.reason, 'no-changes');
  });

  it('allows a dirty under-limit buffer', () => {
    assert.equal(decideStage('a', 'ab').allowed, true);
  });

  it('refuses past 64 KiB whole, naming the limit (no partial stage)', () => {
    const big = 'x'.repeat(EDITOR_MAX_BYTES + 1);
    const decision = decideStage('a', big);
    assert.equal(decision.allowed, false);
    assert.equal(decision.allowed === false && decision.reason, 'over-limit');
    assert.ok(decision.allowed === false && decision.message.includes('65536'));
    assert.ok(decision.allowed === false && decision.message.includes('No partial stage'));
  });

  it('counts UTF-8 bytes, not chars', () => {
    // 'é' is 2 bytes in UTF-8.
    assert.equal(deriveEditorState('', 'é').bytes, 2);
    const over = 'é'.repeat(EDITOR_MAX_BYTES / 2 + 1); // 65538 bytes, 32769 chars
    assert.equal(decideStage('', over).allowed, false);
  });

  it('dirty tracks baseline exactly', () => {
    assert.equal(deriveEditorState('abc', 'abc').dirty, false);
    assert.equal(deriveEditorState('abc', 'abd').dirty, true);
  });
});

describe('close guard (F-06)', () => {
  it('allows clean close and confirms dirty close (preserve-first)', () => {
    assert.deepEqual(decideCloseGuard(false), { action: 'allow-close' });
    const dirty = decideCloseGuard(true);
    assert.equal(dirty.action, 'confirm-preserve');
  });
});

describe('conflict + stage success (F-07/F-16)', () => {
  it('flags only when staged before no longer matches disk', () => {
    assert.equal(deriveConflict('one\n', 'one\n'), null);
    assert.equal(deriveConflict(null, 'anything'), null);
    const conflict = deriveConflict('staged against\n', 'changed outside\n');
    assert.equal(conflict?.diskText, 'changed outside\n');
  });

  it('makes staged text the new editor baseline', () => {
    const next = applyStageSuccess({ text: 'two', baseline: 'one', stagedText: null }, 'two');
    assert.deepEqual(next, { text: 'two', baseline: 'two', stagedText: 'two' });
    assert.equal(deriveEditorState(next.baseline, next.text).dirty, false);
  });
});

describe('selection scope (F-22)', () => {
  it('builds path + line-range + selected text', () => {
    const text = 'one\ntwo\nthree\n';
    const scope = selectionScopeText('src/a.ts', text, 4, 7);
    assert.deepEqual(
      scope && { path: scope.path, startLine: scope.startLine, endLine: scope.endLine, text: scope.text },
      { path: 'src/a.ts', startLine: 2, endLine: 2, text: 'two' },
    );
    assert.equal(scope?.scopeText.startsWith('@src/a.ts#L2-L2'), true);
  });

  it('returns null for an empty selection and clamps ranges', () => {
    assert.equal(selectionScopeText('a.ts', 'abc', 2, 2), null);
    const scope = selectionScopeText('a.ts', 'one\ntwo', 99, 3);
    assert.equal(scope?.startLine, 1);
    assert.equal(scope?.endLine, 2);
    assert.deepEqual(lineColAt('one\ntw', 5), { line: 2, column: 2 });
  });
});
