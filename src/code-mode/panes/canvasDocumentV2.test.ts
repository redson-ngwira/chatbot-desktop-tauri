// Widened .canvas.json blocks: multi-series charts with units and
// reference lines, donut, headings/callouts/lists — legacy shapes
// normalize without changing their meaning.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseCanvasDocument } from './canvasDocument.ts';

const doc = (blocks: unknown, version = 1) =>
  parseCanvasDocument(JSON.stringify({ title: 'Report', version, blocks }));

describe('canvasDocument widened blocks', () => {
  it('normalizes legacy values into one unnamed series', () => {
    const parsed = doc([{ type: 'bar', title: 'Orders', labels: ['Mon'], values: [3] }]);
    assert.deepEqual(parsed.blocks[0], {
      type: 'bar', title: 'Orders', labels: ['Mon'], series: [{ values: [3] }],
    });
  });

  it('keeps multi-series names, tones, unit, source and reference lines', () => {
    const parsed = doc([{
      type: 'line', title: 'Latency', unit: 'ms', source: 'Source: API · last 24h',
      labels: ['00:00', '04:00'],
      series: [{ name: 'p50', values: [40, 50] }, { name: 'p95', values: [90, 120], tone: 'warning' }],
      referenceLines: [{ value: 150, label: 'SLO' }],
    }]);
    assert.deepEqual(parsed.blocks[0], {
      type: 'line', title: 'Latency', unit: 'ms', source: 'Source: API · last 24h',
      labels: ['00:00', '04:00'],
      series: [
        { name: 'p50', values: [40, 50] },
        { name: 'p95', values: [90, 120], tone: 'warning' },
      ],
      referenceLines: [{ value: 150, label: 'SLO' }],
    });
  });

  it('maps legacy slo into a reference line', () => {
    const parsed = doc([{ type: 'bar', labels: ['a'], values: [1], slo: 200 }]);
    const block = parsed.blocks[0];
    assert.equal(block.type, 'bar');
    if (block.type === 'bar') assert.deepEqual(block.referenceLines, [{ value: 200, label: 'SLO' }]);
  });

  it('parses donut, heading, callout, stats, list and todo blocks', () => {
    const parsed = doc([
      { type: 'heading', level: 2, text: 'Overview' },
      { type: 'callout', tone: 'warning', title: 'Heads up', text: 'Deploy in progress' },
      { type: 'stats', items: [{ label: 'Orders', value: 1284 }, { label: 'Uptime', value: '99.9%', tone: 'success' }] },
      { type: 'donut', title: 'Traffic', data: [{ label: 'NA', value: 42 }, { label: 'EU', value: 31 }] },
      { type: 'list', ordered: true, items: ['first'] },
      { type: 'todo', items: [{ label: 'ship', done: true }] },
      { type: 'divider' },
    ], 2);
    assert.deepEqual(parsed.blocks.map((b) => b.type),
      ['heading', 'callout', 'stats', 'donut', 'list', 'todo', 'divider']);
  });

  it('rejects bad alignment and mismatched series lengths humanly', () => {
    assert.throws(
      () => doc([{ type: 'table', columns: ['a'], rows: [['x']], align: ['middle'] }]),
      /Block 1: Table alignment/,
    );
    assert.throws(
      () => doc([{ type: 'bar', labels: ['a', 'b'], series: [{ name: 's', values: [1] }] }]),
      /one value per label/,
    );
  });
});
