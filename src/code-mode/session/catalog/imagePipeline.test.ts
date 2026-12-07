// I2-2 pipeline matrix (F22 decode experiment, pure halves in node):
// magic-byte sniff, header dimensions, EXIF orientation, resize caps,
// token estimates, HEIC/GIF/unknown refusals. Browser decode itself
// is exercised only behind `processImageBytes` in a webview; here the
// no-DOM branch must refuse by name, never pass through silently.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
const match = (value: string, re: RegExp): void => assert.ok(re.test(value), `${value} !~ ${re}`);
import {
  budgetFromModel,
  computeResizeTarget,
  estimateImageTokens,
  jpegExifOrientation,
  orientedDimensions,
  planImagePipeline,
  processImageBytes,
  sniffDimensions,
  sniffImageFormat,
} from './imagePipeline.ts';

function pngBytes(width: number, height: number, pad = 24): Uint8Array {
  const b = new Uint8Array(8 + 4 + 4 + 13 + pad);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  b.set([0, 0, 0, 13], 8);
  b.set([0x49, 0x48, 0x44, 0x52], 12); // IHDR
  const dv = new DataView(b.buffer);
  dv.setUint32(16, width);
  dv.setUint32(20, height);
  return b;
}

function jpegBytes(width: number, height: number, orientation?: number): Uint8Array {
  const bytes: number[] = [0xff, 0xd8];
  if (orientation !== undefined) {
    // APP1 Exif: 'Exif\0\0' + little-endian TIFF, one IFD entry (0x0112).
    const seg: number[] = [0xff, 0xe1, 0, 0, 0x45, 0x78, 0x69, 0x66, 0, 0];
    seg.push(0x49, 0x49, 42, 0, 8, 0, 0, 0); // II, 42, IFD at 8
    seg.push(1, 0); // entry count
    seg.push(0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0); // tag/type/count/value
    seg.push(0, 0, 0, 0); // next IFD
    seg[2] = (seg.length - 2) >> 8;
    seg[3] = (seg.length - 2) & 0xff;
    bytes.push(...seg);
  }
  // SOF0: FF C0 len=17 precision=8 height width components...
  bytes.push(0xff, 0xc0, 0, 17, 8, (height >> 8) & 0xff, height & 0xff, (width >> 8) & 0xff, width & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1);
  return new Uint8Array(bytes);
}

function webpBytes(width: number, height: number): Uint8Array {
  const b = new Uint8Array(30);
  b.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  b.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  b.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
  const w = width - 1;
  const h = height - 1;
  b[24] = w & 0xff; b[25] = (w >> 8) & 0xff; b[26] = (w >> 16) & 0xff;
  b[27] = h & 0xff; b[28] = (h >> 8) & 0xff; b[29] = (h >> 16) & 0xff;
  return b;
}

function gifBytes(width: number, height: number): Uint8Array {
  const b = new Uint8Array(13);
  b.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0); // GIF89a
  b[6] = width & 0xff; b[7] = (width >> 8) & 0xff;
  b[8] = height & 0xff; b[9] = (height >> 8) & 0xff;
  return b;
}

function heicBytes(width: number, height: number): Uint8Array {
  const b = new Uint8Array(48);
  b.set([0, 0, 0, 24], 0);
  b.set([0x66, 0x74, 0x79, 0x70], 4); // ftyp
  b.set([0x68, 0x65, 0x69, 0x63], 8); // heic
  // ispe box at 24: size(4) 'ispe'(4) version/flags(4) width(4) height(4)
  b.set([0, 0, 0, 20], 24);
  b.set([0x69, 0x73, 0x70, 0x65], 28);
  const dv = new DataView(b.buffer);
  dv.setUint32(36, width);
  dv.setUint32(40, height);
  return b;
}

describe('sniff by magic bytes only (I2-2)', () => {
  it('identifies png/jpeg/webp/gif/heic/unknown', () => {
    assert.equal(sniffImageFormat(pngBytes(10, 10)).format, 'png');
    assert.equal(sniffImageFormat(jpegBytes(10, 10)).format, 'jpeg');
    assert.equal(sniffImageFormat(webpBytes(10, 10)).format, 'webp');
    assert.equal(sniffImageFormat(gifBytes(10, 10)).format, 'gif');
    assert.equal(sniffImageFormat(heicBytes(10, 10)).format, 'heic');
    assert.equal(sniffImageFormat(new TextEncoder().encode('not an image')).format, 'unknown');
    assert.equal(sniffImageFormat(new Uint8Array(0)).format, 'unknown');
  });

  it('reads header dimensions for every fixture format', () => {
    assert.deepEqual(sniffDimensions(pngBytes(4000, 3000), 'png'), { width: 4000, height: 3000 });
    assert.deepEqual(sniffDimensions(jpegBytes(1920, 1080), 'jpeg'), { width: 1920, height: 1080 });
    assert.deepEqual(sniffDimensions(webpBytes(640, 480), 'webp'), { width: 640, height: 480 });
    assert.deepEqual(sniffDimensions(gifBytes(32, 32), 'gif'), { width: 32, height: 32 });
    assert.deepEqual(sniffDimensions(heicBytes(4032, 3024), 'heic'), { width: 4032, height: 3024 });
    assert.equal(sniffDimensions(pngBytes(10, 10).slice(0, 10), 'png'), null);
  });
});

describe('EXIF orientation (strip happens on re-encode)', () => {
  it('reads orientation 6 and swaps oriented axes', () => {
    const bytes = jpegBytes(4000, 3000, 6);
    assert.equal(jpegExifOrientation(bytes), 6);
    assert.deepEqual(
      orientedDimensions({ width: 4000, height: 3000 }, 6),
      { width: 3000, height: 4000 },
    );
  });

  it('defaults to 1 without EXIF, and oriented jpeg plans a re-encode', () => {
    assert.equal(jpegExifOrientation(jpegBytes(10, 10)), 1);
    const plan = planImagePipeline(jpegBytes(4000, 3000, 6), { modelId: 'm1' });
    assert.equal(plan.orientation, 6);
    assert.equal(plan.action, 'resize');
    assert.equal(plan.requiresReencode, true);
    assert.deepEqual(plan.orientedDims, { width: 3000, height: 4000 });
  });
});

describe('resize caps + passthrough rule (MC-5 revised)', () => {
  it('downscales only to the cap on the longest side', () => {
    assert.deepEqual(
      computeResizeTarget({ width: 4000, height: 3000 }, { maxDimensionPx: 1568 }),
      { width: 1568, height: 1176, scale: 1568 / 4000, resized: true },
    );
    assert.equal(computeResizeTarget({ width: 800, height: 600 }, { maxDimensionPx: 1568 }).resized, false);
    assert.equal(computeResizeTarget({ width: 800, height: 600 }, {}).resized, false);
  });

  it('budget comes from catalog facts only', () => {
    assert.deepEqual(
      budgetFromModel({ id: 'm', imageTokens: { mode: 'resize-cap', resizeCapPx: 1024 } }),
      { maxDimensionPx: 1024 },
    );
    assert.deepEqual(
      budgetFromModel({ id: 'm', limits: { maxImageDimensionPx: 2048, maxImageBytes: 5_000_000 } }),
      { maxDimensionPx: 2048, maxBytes: 5_000_000 },
    );
    assert.deepEqual(budgetFromModel(undefined), {});
  });

  it('compliant still passes through; oversize resizes with reason', () => {
    const small = planImagePipeline(pngBytes(800, 600), { budget: { maxDimensionPx: 1568 } });
    assert.equal(small.action, 'passthrough');
    assert.equal(small.requiresReencode, false);
    assert.equal(small.resizeReason, undefined);
    const big = planImagePipeline(pngBytes(4000, 3000), {
      model: { id: 'vision-1', imageTokens: { mode: 'resize-cap', resizeCapPx: 1568 } },
    });
    assert.equal(big.action, 'resize');
    assert.deepEqual(big.targetDims, { width: 1568, height: 1176 });
    assert.equal(big.resizeReason, 'resized 4000px->1568px for vision-1');
    const overBytes = planImagePipeline(pngBytes(100, 100, 100_000), { budget: { maxBytes: 1024 } });
    assert.equal(overBytes.action, 'resize');
  });
});

describe('refusals: HEIC/GIF/undecodable never pass through', () => {
  it('HEIC refuses with PNG/JPEG remedy (M-11 branch)', () => {
    const plan = planImagePipeline(heicBytes(4032, 3024));
    assert.equal(plan.action, 'refuse');
    match(plan.refusal?.reason ?? '', /HEIC/);
    match(plan.refusal?.remedy ?? '', /PNG or JPEG/);
  });

  it('GIF and unknown magic refuse by name', () => {
    assert.equal(planImagePipeline(gifBytes(10, 10)).action, 'refuse');
    assert.equal(planImagePipeline(new TextEncoder().encode('hello')).action, 'refuse');
    assert.equal(planImagePipeline(pngBytes(10, 10).slice(0, 8)).action, 'refuse');
  });

  it('processImageBytes: passthrough ok in node; resize refuses without DOM decoder', async () => {
    const small = pngBytes(100, 80);
    const ok = await processImageBytes(small, { budget: { maxDimensionPx: 1568 } });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.bytes, small);
      assert.equal(ok.mime, 'image/png');
      assert.equal(ok.width, 100);
    }
    const big = await processImageBytes(pngBytes(4000, 3000), { budget: { maxDimensionPx: 512 } });
    assert.equal(big.ok, false);
    if (!big.ok) match(big.refusal.reason, /decoder|decode/i);
    const heic = await processImageBytes(heicBytes(100, 100));
    assert.equal(heic.ok, false);
  });
});

describe('token estimates (I2-3)', () => {
  it('patch-formula multiplies patches; unknown stays null', () => {
    const est = estimateImageTokens(
      { width: 1024, height: 512 },
      { mode: 'patch-formula', patchPx: 512 },
    );
    assert.deepEqual(est, { tokens: 2, basis: 'catalog' });
    assert.deepEqual(
      estimateImageTokens({ width: 10, height: 10 }, undefined),
      { tokens: null, basis: 'unknown' },
    );
    assert.deepEqual(
      estimateImageTokens({ width: 10, height: 10 }, { mode: 'unknown' }),
      { tokens: null, basis: 'unknown' },
    );
  });
});
