// Gate presentation states (M-01…M-03/M-11/M-12): the presentation
// wraps the session decision, unknown stays constrained, ceilings
// are numbered, re-gate occasions agree, nothing is silently removed.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CodingModel } from '../bridge/shapes/catalog.ts';
import {
  CLIENT_DEFAULT_CEILINGS,
  checkClientCeilings,
  intakeAcceptAttribute,
  intakeKindForMime,
  presentModalityGate,
  unsupportedMimeReason,
  type GateAttachment,
} from './ModalityGate.ts';

const img = (over: Partial<GateAttachment> = {}): GateAttachment => ({
  kind: 'image', mime: 'image/png', name: 'shot.png', bytes: 2048, ...over,
});
const pdf = (over: Partial<GateAttachment> = {}): GateAttachment => ({
  kind: 'pdf', mime: 'application/pdf', name: 'doc.pdf', pages: 10, bytes: 1_000_000, ...over,
});
function m(over: Partial<CodingModel> = {}): CodingModel {
  return { id: 'm', tools: true, ...over };
}

describe('presentModalityGate wraps the session decision', () => {
  it('text-only route blocks an image, names the fix, offers the selector', () => {
    const p = presentModalityGate(m({ inputModalities: ['text'] }), [img()]);
    assert.equal(p.state, 'blocked');
    assert.equal(p.reasons[0].source, 'session');
    assert.ok(p.reasons[0].reason.includes('image-capable model'));
    assert.equal(p.focusModelSelector, true);
    assert.deepEqual(p.confirmRemove, [{ index: 0, name: 'shot.png', kind: 'image' }]);
  });

  it('unknown model fails closed (unknown ≠ capable)', () => {
    const p = presentModalityGate(undefined, [img()]);
    assert.equal(p.state, 'blocked');
    assert.ok(p.reasons[0].reason.includes('No model is selected'));
  });

  it('capable route passes and routing is labelled, never substituted', () => {
    const p = presentModalityGate(m({ inputModalities: ['text', 'image'] }), [img()]);
    assert.equal(p.state, 'ok');
    assert.equal(p.routing[0].label, 'native image part');
    assert.equal(p.confirmRemove.length, 0);
  });

  it('extract-only PDF converts to labelled derived text', () => {
    const p = presentModalityGate(
      m({ inputModalities: ['text'], pdfHandling: 'extract-only' }), [pdf()],
    );
    assert.equal(p.state, 'convert');
    assert.ok(p.routing[0].label.includes('derived text (extracted)'));
  });

  it('re-gate agrees at send/retry/switch/resume; send requires confirm-to-remove', () => {
    const failing = m({ inputModalities: ['text'] });
    for (const occasion of ['send', 'retry', 'switch', 'resume'] as const) {
      const p = presentModalityGate(failing, [img()], occasion);
      assert.equal(p.state, 'blocked');
      assert.equal(p.requiresConfirmToRemove, occasion === 'send');
    }
  });
});

describe('numbered client-default ceilings (M-12/M-13)', () => {
  it('constants are 20 pages / 10 MiB / 8 images / 5 MiB', () => {
    assert.equal(CLIENT_DEFAULT_CEILINGS.pdfMaxPages, 20);
    assert.equal(CLIENT_DEFAULT_CEILINGS.pdfMaxBytes, 10 * 1024 * 1024);
    assert.equal(CLIENT_DEFAULT_CEILINGS.imageMaxCount, 8);
    assert.equal(CLIENT_DEFAULT_CEILINGS.imageMaxBytes, 5 * 1024 * 1024);
  });

  it('21-page unknown-capability native PDF refuses naming the ceiling', () => {
    // pdfHandling native with absent modalities: session admits, the
    // labelled ceiling still refuses (presentation never invents maxima).
    const model = m({ pdfHandling: 'native' });
    const p = presentModalityGate(model, [pdf({ pages: 21 })]);
    assert.equal(p.state, 'blocked');
    assert.ok(p.reasons.some((r) => r.source === 'client-ceiling' && r.reason.includes('20-page')));
    assert.equal(p.constrainedUnknown, true);
    assert.ok(p.ceilingLabel?.includes('not a provider maximum'));
  });

  it('at every ceiling the native PDF proceeds, labelled constrained', () => {
    const model = m({ pdfHandling: 'native' });
    const p = presentModalityGate(model, [pdf({ pages: 20, bytes: 10 * 1024 * 1024 })]);
    assert.equal(p.state, 'ok');
    assert.equal(p.constrainedUnknown, true);
  });

  it('image count/byte ceilings are checked under unknown capability', () => {
    const nine = Array.from({ length: 9 }, (_, i) => img({ name: `i${i}.png` }));
    const violations = checkClientCeilings(m({}), nine);
    assert.ok(violations.some((v) => v.ceiling === 'imageMaxCount' && v.actual === 9));
    const big = checkClientCeilings(m({}), [img({ bytes: 6 * 1024 * 1024 })]);
    assert.ok(big.some((v) => v.ceiling === 'imageMaxBytes'));
  });

  it('known capable routes are not ceiling-checked', () => {
    const model = m({ inputModalities: ['text', 'pdf'], pdfHandling: 'native' });
    assert.equal(checkClientCeilings(model, [pdf({ pages: 600 })]).length, 0);
  });
});

describe('one supported-types source list (M-11)', () => {
  it('accept excludes HEIC/GIF; detection agrees with the list', () => {
    const accept = intakeAcceptAttribute();
    assert.ok(accept.includes('image/png') && accept.includes('application/pdf'));
    assert.ok(!accept.includes('heic') && !accept.includes('gif'));
    assert.equal(intakeKindForMime('image/heic'), 'unsupported');
    assert.equal(intakeKindForMime('image/gif'), 'unsupported');
    assert.equal(intakeKindForMime('image/png'), 'image');
    assert.equal(intakeKindForMime('application/pdf'), 'pdf');
  });

  it('HEIC refusal carries the convert remedy, never a bare unsupported', () => {
    const reason = unsupportedMimeReason('phone.heic', 'image/heic');
    assert.ok(reason.includes('Convert'));
    assert.ok(reason.includes('PNG'));
  });
});
