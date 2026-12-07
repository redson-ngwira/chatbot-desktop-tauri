// Token estimates + PDF probe routing (M-12…M-14): stated basis,
// conservative when unpublished, numbered ceilings, >50-page
// confirm, >300-page chunk-retrieve, probe costs no model call.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CodingModel } from '../bridge/shapes/catalog.ts';
import {
  estimateBatch,
  estimateLine,
  probeLabel,
  recommendPdfRouting,
} from './TokenEstimate.ts';

function m(over: Partial<CodingModel> = {}): CodingModel {
  return { id: 'm', tools: true, ...over };
}

describe('estimate lines carry their basis (M-14)', () => {
  it('catalog-stated image formula wins and says so', () => {
    const model = m({ imageTokens: { mode: 'unknown', maxTokensPerImage: 1200 } });
    const line = estimateLine(model, { kind: 'image', name: 'a.png', bytes: 9999, detail: 'high' }, 0);
    assert.equal(line.tokens, 1200);
    assert.ok(line.label.includes('catalog-stated'));
  });

  it('unpublished formula stays conservative and labelled', () => {
    const line = estimateLine(m({}), { kind: 'image', name: 'a.png', bytes: 1001, detail: 'low' }, 0);
    assert.equal(line.tokens, 251);
    assert.ok(line.label.includes('conservative estimate'));
    assert.ok(line.label.includes('unpublished'));
  });

  it('image detail is an explicit choice — unset warns, never auto-high', () => {
    const line = estimateLine(m({}), { kind: 'image', bytes: 400 }, 0);
    assert.ok(line.detailWarning?.includes('no silent auto-high'));
    const chosen = estimateLine(m({}), { kind: 'image', bytes: 400, detail: 'low' }, 0);
    assert.equal(chosen.detailWarning, undefined);
  });

  it('batch total sums lines; over-budget blocks with the remove remedy', () => {
    const atts = [
      { kind: 'image' as const, name: 'a.png', bytes: 400, detail: 'low' },
      { kind: 'image' as const, name: 'b.png', bytes: 800, detail: 'low' },
    ];
    const ok = estimateBatch(m({}), atts);
    assert.equal(ok.total, 300);
    assert.equal(ok.overBudget, false);
    const over = estimateBatch(m({}), atts, { budgetTokens: 250 });
    assert.equal(over.overBudget, true);
    assert.ok(over.blockReason?.includes('Remove an attachment'));
  });
});

describe('numbered ceilings in estimates (M-12/M-13)', () => {
  it('PDF pages/bytes ceilings named under unknown capability', () => {
    const batch = estimateBatch(m({}), [
      { kind: 'pdf', name: 'big.pdf', pages: 21, bytes: 11 * 1024 * 1024 },
    ]);
    const ceilings = batch.ceilingViolations.map((v) => v.ceiling).sort();
    assert.deepEqual(ceilings, ['pdfMaxBytes', 'pdfMaxPages']);
  });

  it('nine images violate the 8-image ceiling by name', () => {
    const atts = Array.from({ length: 9 }, () => ({ kind: 'image' as const, bytes: 10, detail: 'low' }));
    const batch = estimateBatch(m({}), atts);
    assert.ok(batch.ceilingViolations.some((v) => v.ceiling === 'imageMaxCount' && v.limit === 8));
  });
});

describe('PDF probe routing (M-12)', () => {
  it('probe label states only facts; no model call is involved', () => {
    assert.equal(
      probeLabel({ pages: 12, bytes: 2048, charsPerPageSample: 900.4 }),
      '12 pages · 2,048 bytes · 900 chars/page sample',
    );
  });

  it('text-dense → extraction-first; sparse → OCR/vision; chart → per-page', () => {
    assert.equal(
      recommendPdfRouting({ pages: 12, bytes: 1, charsPerPageSample: 900 }).route,
      'extraction-first',
    );
    assert.equal(
      recommendPdfRouting({ pages: 12, bytes: 1, charsPerPageSample: 40 }).route,
      'ocr-vision',
    );
    assert.equal(
      recommendPdfRouting({ pages: 12, bytes: 1, charsPerPageSample: 900, chartHeavy: true }).route,
      'native-per-page',
    );
  });

  it('over 50 pages: whole-file confirm with “these pages only” offered', () => {
    const routing = recommendPdfRouting({ pages: 51, bytes: 1, charsPerPageSample: 900 });
    assert.equal(routing.wholeFileNativeRequiresConfirm, true);
    assert.equal(routing.offerThesePagesOnly, true);
    assert.ok(routing.label.includes('these pages only'));
    const under = recommendPdfRouting({ pages: 50, bytes: 1, charsPerPageSample: 900 });
    assert.equal(under.wholeFileNativeRequiresConfirm, false);
  });

  it('over 300 pages: chunk index + retrieved chunks only, never whole', () => {
    const routing = recommendPdfRouting({ pages: 301, bytes: 1, charsPerPageSample: 900 });
    assert.equal(routing.route, 'chunk-retrieve');
    assert.equal(routing.chunkRetrieveOnly, true);
    assert.ok(routing.label.includes('never the whole document'));
  });
});
