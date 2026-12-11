// Selection drag payload parsing (drag lines -> drop on composer).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseSelectionRefDrag, SELECTION_REF_MIME } from './paneModel.ts';

function fakeTransfer(payload: string | null): DataTransfer {
  return {
    types: payload === null ? [] : [SELECTION_REF_MIME],
    getData: (type: string) => (type === SELECTION_REF_MIME ? payload ?? '' : ''),
  } as unknown as DataTransfer;
}

describe('parseSelectionRefDrag', () => {
  it('parses a stamped selection ref', () => {
    const ref = parseSelectionRefDrag(fakeTransfer(
      JSON.stringify({ file: 'config/default.yaml', startLine: 4, endLine: 5 })));
    assert.deepEqual(ref, { file: 'config/default.yaml', startLine: 4, endLine: 5 });
  });

  it('rejects missing, malformed, and inverted payloads', () => {
    assert.equal(parseSelectionRefDrag(fakeTransfer(null)), null);
    assert.equal(parseSelectionRefDrag(fakeTransfer('not json')), null);
    assert.equal(parseSelectionRefDrag(fakeTransfer(JSON.stringify({ file: '', startLine: 1, endLine: 2 }))), null);
    assert.equal(parseSelectionRefDrag(fakeTransfer(JSON.stringify({ file: 'a.ts', startLine: 9, endLine: 2 }))), null);
    assert.equal(parseSelectionRefDrag(fakeTransfer(JSON.stringify({ file: 'a.ts', startLine: 0, endLine: 2 }))), null);
  });
});
