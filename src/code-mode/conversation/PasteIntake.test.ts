// PasteIntake fixtures (C-18/C-19): small text inserts, large
// paste ships placeholder+expansion together, files while busy
// refuse with the spoken message (clipboard untouched), text
// while busy still buffers.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BUSY_FILE_PASTE_MESSAGE, LARGE_PASTE_THRESHOLD_CHARS, classifyPaste,
} from './PasteIntake.ts';
const match_ = (v: string, re: RegExp): void => assert.ok(re.test(v));

const file = { name: 'shot.png', mime: 'image/png', sizeBytes: 123 };

describe('classifyPaste (C-18/C-19)', () => {
  it('small text inserts inline', () => {
    const a = classifyPaste({ text: 'hello', busy: false });
    assert.deepEqual(a, { kind: 'insert-text', text: 'hello' });
  });

  it('large text becomes placeholder + stored expansion', () => {
    const big = 'x'.repeat(LARGE_PASTE_THRESHOLD_CHARS + 1);
    const a = classifyPaste({ text: big, busy: false });
    assert.equal(a.kind, 'insert-placeholder');
    if (a.kind === 'insert-placeholder') {
      match_(a.placeholder, /^\{\{paste:/);
      assert.equal(a.expansionText, big);
    }
  });

  it('files while busy refuse with the spoken message (C-19)', () => {
    const a = classifyPaste({ files: [file], busy: true });
    assert.equal(a.kind, 'refuse-files-busy');
    if (a.kind === 'refuse-files-busy') {
      assert.equal(a.message, BUSY_FILE_PASTE_MESSAGE);
      match_(a.message, /^Wait for the current response/);
      match_(a.message, /paste again/);
    }
  });

  it('files while idle delegate to multimodal intake', () => {
    const a = classifyPaste({ files: [file], busy: false });
    assert.equal(a.kind, 'delegate-files');
  });

  it('text while busy still buffers', () => {
    const a = classifyPaste({ text: 'follow-up thought', busy: true });
    assert.deepEqual(a, { kind: 'insert-text', text: 'follow-up thought' });
  });

  it('mixed paste keeps both legs honest', () => {
    const a = classifyPaste({ text: 'caption', files: [file], busy: true });
    assert.equal(a.kind, 'mixed');
    if (a.kind === 'mixed') {
      assert.equal(a.textAction.kind, 'insert-text');
      assert.equal(a.fileAction.kind, 'refuse-files-busy');
    }
  });

  it('empty paste is a noop', () => {
    assert.deepEqual(classifyPaste({ busy: false }), { kind: 'noop' });
  });
});
