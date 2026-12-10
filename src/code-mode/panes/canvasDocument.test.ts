import assert from 'node:assert/strict';
import { it } from 'node:test';
import { parseCanvasDocument } from './canvasDocument.ts';

it('keeps table cell values and rejects executable blocks', () => {
  const canvas = (block: unknown) => JSON.stringify({ title: 'Report', version: 1, blocks: [block] });
  assert.deepEqual(parseCanvasDocument(canvas({ type: 'table', columns: ['Name', 'Done'], rows: [['A', true]] })), {
    title: 'Report', blocks: [{ type: 'table', title: undefined, columns: ['Name', 'Done'], rows: [['A', true]] }],
  });
  assert.throws(() => parseCanvasDocument(canvas({ type: 'script', text: 'return 1' })), /Block 1/);
  assert.throws(() => parseCanvasDocument(canvas({ type: 'table', columns: ['Name'], rows: [['A', 'B']] })), /one cell per column/);
});
