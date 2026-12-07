// Preview derivation fixtures (V-07…V-11, V-18, B3/B4): blocked
// categories never echo the URL, presets clamp, copy text carries
// origin+path+numbers only, wildbind origins stay distinct.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { InspectReport } from '../bridge/shapes/preview.ts';
import {
  blockedMessage, blockedReasonOf, buildComposerText, buildCopyText,
  clampCustomWidth, isWildcardBindAddress, overflowSummary,
} from './PreviewModel.ts';

const report: InspectReport = {
  origin: 'http://localhost:3000', path: '/app?tab=1',
  width: 1280, height: 800, documentWidth: 1280, documentHeight: 2400,
  dpr: 2, domReadyMs: 120.4, loadMs: 340.6, scanCount: 750,
  overflowTotal: 37,
  overflow: [{ tag: 'div', left: 1200, right: 1400, width: 200 }],
  consoleEntries: [{ level: 'error', message: 'boom at token=sk-abcdefghijklmnopqrstuvwxyz' }],
  consoleTotal: 3, consoleDropped: 1,
  hostWidth: 1260, hostHeight: 800, sizeMismatch: true,
};

describe('blocked categories (V-08)', () => {
  it('maps host refusals to categories without echoing the URL', () => {
    assert.equal(blockedReasonOf(new Error('preview navigation blocked: OffOrigin')), 'off-origin');
    assert.equal(blockedReasonOf('preview navigation blocked: NonLocal'), 'non-local');
    assert.equal(blockedReasonOf('BadScheme'), 'bad-scheme');
    assert.equal(blockedReasonOf('Credentials bad'), 'credentials');
    assert.equal(blockedReasonOf(new Error('something else')), null);
    for (const cat of ['off-origin', 'non-local', 'bad-scheme', 'credentials'] as const) {
      assert.ok(!blockedMessage(cat).includes('localhost'));
      assert.ok(!blockedMessage(cat).includes('?'));
    }
  });
});

describe('presets + bind addresses (V-07/V-18)', () => {
  it('custom width clamps to 320–2560', () => {
    assert.equal(clampCustomWidth(100), 320);
    assert.equal(clampCustomWidth(99999), 2560);
    assert.equal(clampCustomWidth(1024), 1024);
  });

  it('0.0.0.0 and [::] are wildcard binds distinct from localhost/[::1]', () => {
    assert.equal(isWildcardBindAddress('http://0.0.0.0:3000'), true);
    assert.equal(isWildcardBindAddress('http://[::]:3000'), true);
    assert.equal(isWildcardBindAddress('localhost:3000'), false);
    assert.equal(isWildcardBindAddress('http://[::1]:5173'), false);
  });
});

describe('report honesty (V-09/B4)', () => {
  it('overflow summary is shown-of-total', () => {
    assert.equal(overflowSummary(report), '1 shown of 37');
  });

  it('copy text is origin+path+numbers only — no console/page text', () => {
    const copy = buildCopyText(report);
    assert.ok(copy.startsWith('Preview http://localhost:3000/app?tab=1'));
    assert.ok(!copy.includes('boom'));
    assert.ok(!copy.includes('sk-'));
    assert.ok(/size-mismatch/.test(copy));
  });

  it('composer text is labelled untrusted and redacts secret shapes', () => {
    const text = buildComposerText(report);
    assert.ok(/Untrusted page-derived preview report/.test(text));
    assert.ok(!text.includes('sk-abcdefghij'));
    assert.ok(/host\/page size mismatch/.test(text));
  });
});
