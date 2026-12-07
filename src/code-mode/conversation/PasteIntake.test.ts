// PasteIntake fixtures (C-18/C-19): small text inserts, large
// paste ships placeholder+expansion together, files while busy
// refuse with the spoken message (clipboard untouched), text
// while busy still buffers.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BUSY_FILE_PASTE_MESSAGE, LARGE_PASTE_THRESHOLD_CHARS, classifyPaste,
  ingestPastedFiles, type UploadedPasteAttachment,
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

describe('ingestPastedFiles (upload seam)', () => {
  const withBytes = {
    name: 'shot.png', mime: 'image/png', sizeBytes: 4,
    file: new Blob(['data'], { type: 'image/png' }),
  };

  it('uploaded file becomes a tray ref carrying the uploadId', async () => {
    const attached: UploadedPasteAttachment[] = [];
    const notices: string[] = [];
    const result = await ingestPastedFiles([withBytes], {
      upload: async () => ({ uploadId: 'up-1', name: 'shot.png', mime: 'image/png' }),
      onAttachment: (a) => attached.push(a),
      onNotice: (m) => notices.push(m),
    });
    assert.deepEqual(result, { uploaded: 1, failed: 0 });
    assert.deepEqual(attached, [{
      uploadId: 'up-1', label: 'shot.png', mime: 'image/png', provenance: 'pasted-file',
    }]);
    assert.deepEqual(notices, []);
  });

  it('metadata-only file refuses by name; a failed upload does not block the rest', async () => {
    const attached: UploadedPasteAttachment[] = [];
    const notices: string[] = [];
    let calls = 0;
    const result = await ingestPastedFiles([
      { name: 'ghost.png', mime: 'image/png' },
      { ...withBytes, name: 'bad.png' },
      withBytes,
    ], {
      upload: async (f) => {
        calls += 1;
        if (f.name === 'bad.png') throw new Error('server said no');
        return { uploadId: 'up-2', name: f.name, mime: f.mime };
      },
      onAttachment: (a) => attached.push(a),
      onNotice: (m) => notices.push(m),
    });
    assert.equal(calls, 2);
    assert.deepEqual(result, { uploaded: 1, failed: 2 });
    assert.equal(attached.length, 1);
    assert.ok(/ghost\.png.*without file data/.test(notices[0]));
    assert.ok(/bad\.png.*server said no/.test(notices[1]));
  });
});
