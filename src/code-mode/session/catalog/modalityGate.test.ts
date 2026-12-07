// Modality tables (MC-2/MC-3/MC-7, T1-1/T1-2, G-70): tri-state x kind,
// re-gate matrix over the seven occasions, 600-page PDF estimate,
// §D2a refusal literals, send-order guard.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CodingModel } from '../../bridge/shapes/catalog.ts';
import {
  attachmentKind, attachmentRoleError, canAcceptAttachments, estimateAttachmentsTokens,
  estimateAttachmentTokens, MODALITY_GATE_OCCASIONS, MODALITY_REFUSAL_AUDIO,
  MODALITY_REFUSAL_IMAGE, MODALITY_REFUSAL_PDF, MODALITY_REFUSAL_VIDEO, reGateAttachments,
  type GateAttachment,
} from './modalityGate.ts';

const img: GateAttachment = { kind: 'image', mime: 'image/png', bytes: 2048 };
const pdf: GateAttachment = { kind: 'pdf', mime: 'application/pdf', pages: 600, bytes: 3_000_000 };
const audio: GateAttachment = { kind: 'audio', mime: 'audio/wav', bytes: 1000 };
const video: GateAttachment = { kind: 'video', mime: 'video/mp4', bytes: 1000 };
function m(over: Partial<CodingModel> = {}): CodingModel {
  return { id: 'm', tools: true, ...over };
}

describe('canAcceptAttachments tri-state matrix (MC-7)', () => {
  it('text always ok, even with unknown model', () => {
    assert.equal(canAcceptAttachments(undefined, [{ kind: 'text' }]).outcome, 'ok');
    assert.equal(canAcceptAttachments(null, []).outcome, 'ok');
  });

  it('unknown model = text-only fail-closed for media', () => {
    const v = canAcceptAttachments(undefined, [img]);
    assert.equal(v.outcome, 'blocked');
    if (v.outcome === 'blocked') assert.ok(v.reasons[0].reason.includes('No model is selected'));
  });

  it('absent modalities = unknown = block-and-ask', () => {
    const v = canAcceptAttachments(m({ inputModalities: undefined }), [img]);
    assert.equal(v.outcome, 'blocked');
    if (v.outcome === 'blocked') assert.ok(v.reasons[0].reason.includes('unknown'));
  });

  it('explicit list with kind: ok', () => {
    assert.equal(canAcceptAttachments(m({ inputModalities: ['text', 'image'] }), [img]).outcome, 'ok');
  });

  it('explicit list without kind: §D2a literals per kind', () => {
    const textOnly = m({ inputModalities: ['text'] });
    const cases: [GateAttachment, string][] = [
      [img, MODALITY_REFUSAL_IMAGE],
      [pdf, MODALITY_REFUSAL_PDF],
      [audio, MODALITY_REFUSAL_AUDIO],
      [video, MODALITY_REFUSAL_VIDEO],
    ];
    for (const [att, literal] of cases) {
      const v = canAcceptAttachments(textOnly, [att]);
      assert.equal(v.outcome, 'blocked');
      if (v.outcome === 'blocked') assert.equal(v.reasons[0].reason, literal);
    }
    assert.equal(MODALITY_REFUSAL_IMAGE, 'Choose an image-capable model before attaching an image.');
    assert.equal(MODALITY_REFUSAL_PDF, 'Choose a PDF-capable model before attaching a PDF.');
  });

  it('pdf extract-only converts (never silently stripped)', () => {
    const model = m({ inputModalities: ['text'], pdfHandling: 'extract-only' });
    const v = canAcceptAttachments(model, [pdf]);
    assert.equal(v.outcome, 'convert');
    if (v.outcome === 'convert') {
      assert.equal(v.convert[0].method, 'extracted');
      assert.equal(v.convert[0].kind, 'pdf');
    }
  });

  it('pdf native supported even when list lacks pdf', () => {
    const model = m({ inputModalities: ['text'], pdfHandling: 'native', limits: { maxPdfPages: 1000 } });
    assert.equal(canAcceptAttachments(model, [pdf]).outcome, 'ok');
  });

  it('pdf over page limit blocked with remedy', () => {
    const model = m({ inputModalities: ['text', 'pdf'], limits: { maxPdfPages: 100 } });
    const v = canAcceptAttachments(model, [pdf]);
    assert.equal(v.outcome, 'blocked');
    if (v.outcome === 'blocked') assert.ok(v.reasons[0].reason.includes('100'));
  });

  it('image count over limit blocked', () => {
    const model = m({ inputModalities: ['text', 'image'], limits: { maxImagesPerRequest: 1 } });
    const v = canAcceptAttachments(model, [img, img]);
    assert.equal(v.outcome, 'blocked');
  });

  it('mixed blocked wins over convert', () => {
    const model = m({ inputModalities: ['text'], pdfHandling: 'extract-only' });
    const v = canAcceptAttachments(model, [pdf, img]);
    assert.equal(v.outcome, 'blocked');
  });

  it('kind derived from mime only, never filename', () => {
    assert.equal(attachmentKind({ mime: 'image/jpeg', name: 'evil.exe' }), 'image');
    assert.equal(attachmentKind({ name: 'photo.png' }), 'file');
    assert.equal(attachmentKind({ kind: 'audio', mime: 'image/png' }), 'audio');
  });

  it('no id-substring inference: vision-looking id with text modalities still blocked', () => {
    const tricky = m({ id: 'gpt-vision-turbo', inputModalities: ['text'] });
    assert.equal(canAcceptAttachments(tricky, [img]).outcome, 'blocked');
  });
});

describe('re-gate matrix: identical verdict at every occasion (T1-2)', () => {
  it('seven occasions, same decision', () => {
    assert.deepEqual([...MODALITY_GATE_OCCASIONS], ['attach', 'retry', 'switch', 'heal', 'profile', 'resume', 'send']);
    const failing = m({ inputModalities: ['text'] });
    const passing = m({ inputModalities: ['text', 'image'] });
    for (const occasion of MODALITY_GATE_OCCASIONS) {
      assert.equal(reGateAttachments(failing, [img], occasion).outcome, 'blocked');
      assert.equal(reGateAttachments(passing, [img], occasion).outcome, 'ok');
      assert.equal(reGateAttachments(undefined, [img], occasion).outcome, 'blocked');
    }
  });
});

describe('media token estimates (MC-3/G-70)', () => {
  it('600-page native PDF without formula: exactly 1,200,000 flagged estimate', () => {
    const model = m({ inputModalities: ['text', 'pdf'], pdfHandling: 'native' });
    const est = estimateAttachmentTokens(model, pdf);
    assert.equal(est.tokens, 1_200_000);
    assert.equal(est.basis, 'estimate');
  });

  it('extract-only PDF: derived bytes through bytes-only rule', () => {
    const model = m({ pdfHandling: 'extract-only' });
    const est = estimateAttachmentTokens(model, { kind: 'pdf', bytes: 4001, derivedText: { filename: 'a.pdf', method: 'extracted' } });
    assert.equal(est.tokens, Math.ceil(4001 / 4));
    assert.equal(est.basis, 'estimate');
  });

  it('unknown-formula image falls back to ceil(bytes/4), flagged', () => {
    const est = estimateAttachmentTokens(m({}), { kind: 'image', bytes: 1001 });
    assert.equal(est.tokens, 251);
    assert.equal(est.basis, 'estimate');
  });

  it('catalog descriptor maxTokensPerImage wins with catalog basis', () => {
    const model = m({ imageTokens: { mode: 'unknown', maxTokensPerImage: 1200 } });
    const est = estimateAttachmentTokens(model, { kind: 'image', bytes: 999999 });
    assert.equal(est.tokens, 1200);
    assert.equal(est.basis, 'catalog');
  });

  it('totals sum per-attachment estimates', () => {
    const model = m({ inputModalities: ['image'] });
    const r = estimateAttachmentsTokens(model, [{ kind: 'image', bytes: 400 }, { kind: 'image', bytes: 800 }]);
    assert.equal(r.total, 100 + 200);
    assert.equal(r.perAttachment.length, 2);
  });
});

describe('send-order guard (G-69)', () => {
  it('assistant-role image refused; user/tool admitted', () => {
    assert.ok(attachmentRoleError('assistant', [img]) !== null);
    assert.equal(attachmentRoleError('user', [img]), null);
    assert.equal(attachmentRoleError('tool', [img]), null);
    assert.equal(attachmentRoleError('assistant', [{ kind: 'text' }]), null);
  });
});
