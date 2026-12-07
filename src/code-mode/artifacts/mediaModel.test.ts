// Media fixtures (A-08/A-20/A-21b/A-10): the verbatim image
// allowlist gates, typed-ref resolution (never faked from text),
// hold-until-turn-end placement, capture limits + redaction note.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  EVIDENCE_REDACTION_NOTE, IMAGE_PLACEHOLDER_TEXT, evidenceDisplayPath,
  hasTypedMediaRef, imageAllowlistVerdict, isAllowedImageSrc, mediaDisplayName,
  mediaPlacement, resolveMediaSrc, validateEvidenceMedia, validateEvidenceMediaBatch,
  type MediaRef,
} from './mediaModel.ts';

const assertMatch = (value: string, pattern: RegExp) => assert.ok(pattern.test(value));

const hex32 = '0123456789abcdef0123456789abcdef';

describe('image allowlist (A-21b verbatim gate)', () => {
  it('allows /api/uploads/<32-hex> and its /thumbnail form only', () => {
    assert.equal(isAllowedImageSrc(`/api/uploads/${hex32}`), true);
    assert.equal(isAllowedImageSrc(`/api/uploads/${hex32}/thumbnail`), true);
    assert.equal(isAllowedImageSrc('/api/uploads/abc123'), false);
    assert.equal(isAllowedImageSrc(`/api/uploads/${hex32}/full`), false);
    assert.equal(isAllowedImageSrc(`/api/uploads/${hex32.slice(1)}`), false);
  });

  it('allows credential-free public HTTPS within 4096 chars', () => {
    assert.equal(isAllowedImageSrc('https://example.com/a/b.png?x=1'), true);
    assert.equal(isAllowedImageSrc('https://cdn.images.example.org/pic.jpg'), true);
    const long = `https://example.com/${'a'.repeat(4100)}.png`;
    assert.equal(isAllowedImageSrc(long), false);
  });

  it('rejects credentials, IPs, localhost/internal hosts, and non-HTTPS', () => {
    assert.equal(isAllowedImageSrc('https://user:pass@example.com/a.png'), false);
    assert.equal(isAllowedImageSrc('https://192.168.1.5/a.png'), false);
    assert.equal(isAllowedImageSrc('https://[::1]/a.png'), false);
    assert.equal(isAllowedImageSrc('https://localhost:5174/a.png'), false);
    assert.equal(isAllowedImageSrc('https://printer.local/a.png'), false);
    assert.equal(isAllowedImageSrc('https://service.internal/a.png'), false);
    assert.equal(isAllowedImageSrc('https://intranet/a.png'), false);
    assert.equal(isAllowedImageSrc('http://example.com/a.png'), false);
    assert.equal(isAllowedImageSrc('//example.com/a.png'), false);
    assert.equal(isAllowedImageSrc('data:image/png;base64,AAAA'), false);
    assert.equal(isAllowedImageSrc('blob:https://example.com/id'), false);
    assert.equal(isAllowedImageSrc(''), false);
    assert.equal(isAllowedImageSrc(' https://example.com/a.png'), false);
  });

  it('rejected verdicts carry a spoken reason; the placeholder is text', () => {
    const v = imageAllowlistVerdict('http://example.com/a.png');
    assert.equal(v.allowed, false);
    assert.ok(v.reason.length > 0);
    assertMatch(IMAGE_PLACEHOLDER_TEXT, /image omitted/);
  });
});

describe('typed-ref resolution (never faked from text)', () => {
  const img = (partial: Partial<MediaRef>): MediaRef => ({ kind: 'image', mime: 'image/png', ...partial });

  it('resolves a 32-hex upload id to its /api/uploads address', () => {
    const r = resolveMediaSrc(img({ uploadId: hex32 }));
    assert.equal(r.src, `/api/uploads/${hex32}`);
    assert.equal(r.source, 'upload');
  });

  it('resolves an allowlisted public URL but placeholders a rejected one', () => {
    assert.equal(resolveMediaSrc(img({ url: 'https://example.com/a.png' })).src, 'https://example.com/a.png');
    const bad = resolveMediaSrc(img({ url: 'http://192.168.0.9/a.png' }));
    assert.equal(bad.src, undefined);
    assert.equal(bad.placeholder, IMAGE_PLACEHOLDER_TEXT);
  });

  it('never fabricates an address from a workspace path', () => {
    const r = resolveMediaSrc(img({ path: 'assets/chart.png' }));
    assert.equal(r.src, undefined);
    assertMatch(r.placeholder ?? '', /files seam/);
  });

  it('hasTypedMediaRef is false for text-only refs', () => {
    assert.equal(hasTypedMediaRef(img({}),), false);
    assert.equal(hasTypedMediaRef(img({ path: 'a.png' })), true);
    assert.equal(hasTypedMediaRef(undefined), false);
    assert.equal(mediaDisplayName(img({ path: 'assets/chart.png' })), 'chart.png');
    assert.equal(mediaDisplayName(img({ name: 'Chart', path: 'assets/chart.png' })), 'Chart');
  });
});

describe('placement (A-20 hold-until-turn-end)', () => {
  it('holds completed images during the turn and places them after', () => {
    const m: MediaRef = { kind: 'image', mime: 'image/png', path: 'a.png' };
    assert.equal(mediaPlacement(m, false), 'held-activity');
    assert.equal(mediaPlacement(m, true), 'after-answer');
    assert.equal(mediaPlacement(m, undefined), 'after-answer');
  });

  it('video/audio are never held as images are', () => {
    assert.equal(mediaPlacement({ kind: 'video', mime: 'video/mp4', path: 'v.mp4' }, false), 'after-answer');
    assert.equal(mediaPlacement({ kind: 'audio', mime: 'audio/ogg', path: 'a.ogg' }, false), 'after-answer');
  });
});

describe('evidence captures (A-10 storage rules)', () => {
  it('states the verbatim redaction note and ?redacted display paths', () => {
    assert.equal(EVIDENCE_REDACTION_NOTE, 'query strings and metadata removed at capture');
    assert.equal(
      evidenceDisplayPath({ kind: 'screenshot', path: 'ev/a.png', originPath: 'https://x.test/p?token=secret' }),
      'https://x.test/p?redacted',
    );
    assert.equal(
      evidenceDisplayPath({ kind: 'screenshot', path: 'ev/a.png', redactedPath: 'ev/a.png?redacted' }),
      'ev/a.png?redacted',
    );
  });

  it('refuses over-limit screenshots and recordings naming the cap', () => {
    const big = validateEvidenceMedia({ kind: 'screenshot', path: 'a.png', byteSize: 6 * 1024 * 1024 });
    assert.equal(big.ok, false);
    assertMatch(big.reasons.join(' '), /5 MiB cap/);
    const wide = validateEvidenceMedia({ kind: 'screenshot', path: 'a.png', width: 3000, height: 100 });
    assert.equal(wide.ok, false);
    assertMatch(wide.reasons.join(' '), /2560 px cap/);
    assert.equal(validateEvidenceMedia({ kind: 'screenshot', path: 'a.png', byteSize: 1024, width: 800, height: 600 }).ok, true);
    const longRec = validateEvidenceMedia({ kind: 'recording', path: 'a.webm', durationSec: 61 });
    assert.equal(longRec.ok, false);
    assertMatch(longRec.reasons.join(' '), /60 s cap/);
  });

  it('caps screenshots at 20 per task in batch validation', () => {
    const refs = Array.from({ length: 21 }, () => ({ kind: 'screenshot' as const, path: 'a.png' }));
    const v = validateEvidenceMediaBatch(refs);
    assert.equal(v.ok, false);
    assertMatch(v.reasons.join(' '), /20 per task cap/);
    assert.equal(validateEvidenceMediaBatch(refs.slice(0, 20)).ok, true);
  });
});
