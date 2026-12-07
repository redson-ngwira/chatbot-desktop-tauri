// K8 rebind model: ST-22 validation flows with the real landed
// validator + K1 projection (fake storage = plain override maps).
// Reserved strokes rejected; same-context conflicts named;
// different-context reuse allowed; per-row reset.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  keymapBindingsForValidation, bindingTable,
} from './keymap.ts';
import { attemptRebind, hasOverride, removeOverride } from './rebindModel.ts';
const match_ = (v: string, re: RegExp): void => assert.ok(re.test(v));

const bindings = keymapBindingsForValidation('ctrl');
const labels = Object.fromEntries(bindingTable.map((r) => [r.id, r.label]));

function attempt(overrides: Record<string, string>, actionId: string, chord: string) {
  return attemptRebind({ bindings, overrides, actionId, chord, labels });
}

describe('attemptRebind (K8 via ST-22)', () => {
  it('a fresh free chord binds and normalises', () => {
    const r = attempt({}, 'quick-open.open', 'Ctrl+Shift+K');
    assert.equal(r.ok, true);
    assert.equal(r.overrides['quick-open.open'], 'ctrl+shift+k');
  });

  it('reserved strokes are never bindable (Esc, Ctrl+C, Ctrl+D)', () => {
    for (const chord of ['escape', 'ctrl+c', 'ctrl+d']) {
      const r = attempt({}, 'quick-open.open', chord);
      assert.equal(r.ok, false, chord);
      assert.equal(r.reason, 'reserved-chord', chord);
      match_(r.error ?? '', /reserved/);
    }
  });

  it('same-context conflict names the conflicting action', () => {
    // command-palette.open defaults to ctrl+shift+p in ctx 'code';
    // quick-open.open shares that context.
    const r = attempt({}, 'quick-open.open', 'ctrl+shift+p');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'conflict');
    assert.equal(r.conflictingActionId, 'command-palette.open');
    match_(r.error ?? '', /Command Palette/);
  });

  it('same chord in a different context is allowed', () => {
    // model.cycle is ctrl+/ in 'code'; help.keyboard-shortcuts is
    // ctrl+/ in 'chat' — binding model.cycle's sibling is fine, and
    // rebinding a chat action to a code chord must not conflict.
    const r = attempt({}, 'help.keyboard-shortcuts', 'ctrl+shift+p');
    assert.equal(r.ok, true);
  });

  it('invalid/multi-stroke chords are refused without mutating overrides', () => {
    const before = { 'quick-open.open': 'ctrl+shift+k' };
    const r = attempt(before, 'quick-open.open', 'ctrl+shift');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'invalid-chord');
    assert.deepEqual(r.overrides, before);
  });

  it('conflict against an existing override (not just defaults) is named', () => {
    const r = attempt({ 'model.cycle': 'ctrl+shift+m' }, 'quick-open.open', 'ctrl+shift+m');
    assert.equal(r.ok, false);
    assert.equal(r.conflictingActionId, 'model.cycle');
  });
});

describe('per-row reset (K8)', () => {
  it('removeOverride drops one entry and keeps siblings', () => {
    const next = removeOverride({ 'a.one': 'ctrl+a', 'b.two': 'ctrl+b' }, 'a.one');
    assert.deepEqual(next, { 'b.two': 'ctrl+b' });
    assert.equal(hasOverride(next, 'a.one'), false);
    assert.equal(hasOverride(next, 'b.two'), true);
  });
});
