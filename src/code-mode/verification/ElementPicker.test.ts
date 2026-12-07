// Element-pick validation fixtures (V-22 vs landed RP-U27 host
// validator): origin lock first, tag/role/text bounds, rect rules,
// unknown fields (images) denied, tray provenance user-selected.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  pickMessageText, pickToTrayChip, pickerReducer, validatePickPayload,
} from './ElementPicker.ts';

const ORIGIN = 'http://localhost:5173';
const good = {
  origin: ORIGIN, tag: 'button', role: 'button', text: 'Save',
  rect: { left: 1, top: 2, width: 80, height: 24 },
};

describe('validatePickPayload mirrors the host validator', () => {
  it('accepts a well-formed pick and names source-capped text', () => {
    const ok = validatePickPayload(good, ORIGIN);
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.pick.textCapped, false);
      const capped = validatePickPayload({ ...good, text: 'x'.repeat(200) }, ORIGIN);
      assert.equal(capped.ok && capped.pick.textCapped, true);
    }
  });

  it('refuses foreign origin before any other check', () => {
    const bad = validatePickPayload({ ...good, origin: 'http://localhost:9999', tag: '' }, ORIGIN);
    assert.equal(bad.ok, false);
    if (!bad.ok) assert.ok(/off-origin/.test(bad.reason));
  });

  it('bounds tag/role/text and rejects control characters', () => {
    assert.equal(validatePickPayload({ ...good, tag: 't'.repeat(33) }, ORIGIN).ok, false);
    assert.equal(validatePickPayload({ ...good, tag: 'a\rb' }, ORIGIN).ok, false);
    assert.equal(validatePickPayload({ ...good, role: 'r'.repeat(33) }, ORIGIN).ok, false);
    assert.equal(validatePickPayload({ ...good, text: 'x'.repeat(201) }, ORIGIN).ok, false);
    assert.equal(validatePickPayload({ ...good, text: 'a\u0007b' }, ORIGIN).ok, false);
    assert.equal(validatePickPayload({ ...good, text: 'a\nb\tc' }, ORIGIN).ok, true);
    assert.equal(validatePickPayload({ ...good, role: '' }, ORIGIN).ok, true);
  });

  it('rect must be finite, bounded, and non-negative in size', () => {
    assert.equal(validatePickPayload({ ...good, rect: { ...good.rect, left: Number.NaN } }, ORIGIN).ok, false);
    assert.equal(validatePickPayload({ ...good, rect: { ...good.rect, left: 100001 } }, ORIGIN).ok, false);
    const neg = validatePickPayload({ ...good, rect: { ...good.rect, width: -1 } }, ORIGIN);
    assert.equal(neg.ok, false);
    if (!neg.ok) assert.ok(/negative/.test(neg.reason));
  });

  it('unknown fields denied — images/screenshots cannot enter the schema', () => {
    assert.equal(validatePickPayload({ ...good, screenshot: 'data:image/png;base64,x' }, ORIGIN).ok, false);
    assert.equal(validatePickPayload({ ...good, selectorPath: 'div > button' }, ORIGIN).ok, false);
    assert.equal(validatePickPayload(null, ORIGIN).ok, false);
  });
});

describe('picker machine + tray hand-off (B9/B11)', () => {
  it('Esc exits armed with nothing inserted; only armed can pick', () => {
    assert.equal(pickerReducer('idle', 'arm'), 'armed');
    assert.equal(pickerReducer('armed', 'esc'), 'escaped');
    assert.equal(pickerReducer('idle', 'picked'), 'idle');
    assert.equal(pickerReducer('armed', 'picked'), 'picked');
    assert.equal(pickerReducer('picked', 'reset'), 'idle');
  });

  it('chip is labelled user-selected with rect and capped-text naming', () => {
    const ok = validatePickPayload({ ...good, text: 'x'.repeat(200) }, ORIGIN);
    assert.equal(ok.ok, true);
    if (!ok.ok) return;
    const chip = pickToTrayChip(ok.pick, 'chip-1');
    assert.equal(chip.provenance, 'user-selected');
    assert.ok(/rect 80×24/.test(chip.detail));
    assert.ok(/capped at 200/.test(chip.detail));
    assert.ok(/User-selected element <button role=button>/.test(pickMessageText(ok.pick)));
  });
});
