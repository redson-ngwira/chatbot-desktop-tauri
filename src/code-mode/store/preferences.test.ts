// Hand-authored oracles from the state spec Frozen contract malformed
// table (G-45/ST-03), unknown-field round-trip (G-43), profile ids
// (ST-21), and keymapOverrides validation (ST-22 / keyboard K8).
// Ambient node:test/node:assert types come from bridge/node-test.d.ts.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_LAYOUT,
  assertLiveProfile,
  isReservedChord,
  keymapKeyForProfile,
  layoutKeyForProfile,
  normalizeChord,
  normalizeLayoutPatch,
  parseKeymapOverridesJson,
  parseLayoutJson,
  parseLayoutRecord,
  serializeKeymapOverrides,
  serializeLayout,
  validateKeymapOverrides,
} from './preferences.ts';

function captureError(fn: () => void): Error {
  try {
    fn();
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
  return new Error('no error thrown');
}

describe('layout malformed table (ST-03/G-45, A-03)', () => {
  it('missing key / empty / bad JSON -> all defaults', () => {
    for (const text of [null, undefined, '', '{bad json', 'null', '"just a string"', '[1,2]']) {
      const parsed = parseLayoutJson(text);
      assert.deepEqual(parsed.layout, { ...DEFAULT_LAYOUT }, String(text));
      assert.deepEqual(parsed.unknownFields, {});
    }
  });

  it('finite out-of-range width clamps (not defaults); fractional rounds', () => {
    assert.equal(parseLayoutJson('{"width":9999}').layout.width, 760);
    assert.equal(parseLayoutJson('{"width":100}').layout.width, 320);
    assert.equal(parseLayoutJson('{"width":-50}').layout.width, 320);
    assert.equal(parseLayoutJson('{"width":460.6}').layout.width, 461);
    assert.equal(parseLayoutJson('{"width":320}').layout.width, 320);
    assert.equal(parseLayoutJson('{"width":760}').layout.width, 760);
  });

  it('wrong-typed or non-finite width -> 460, valid siblings kept', () => {
    assert.deepEqual(parseLayoutJson('{"width":"wide","inspector":false}').layout, {
      width: 460,
      inspector: false,
      tasks: true,
    });
    assert.equal(parseLayoutRecord({ width: Number.POSITIVE_INFINITY }).layout.width, 460);
    assert.equal(parseLayoutRecord({ width: Number.NaN }).layout.width, 460);
    assert.equal(parseLayoutJson('{"width":1e999}').layout.width, 460);
    assert.equal(parseLayoutJson('{"width":null}').layout.width, 460);
  });

  it('wrong-typed visibility flag -> true for that flag only', () => {
    assert.deepEqual(parseLayoutJson('{"width":500,"inspector":"no","tasks":false}').layout, {
      width: 500,
      inspector: true,
      tasks: false,
    });
    assert.deepEqual(parseLayoutJson('{"inspector":0,"tasks":1}').layout, {
      width: 460,
      inspector: true,
      tasks: true,
    });
  });

  it('missing fields take defaults; exact record round-trips identical', () => {
    assert.deepEqual(parseLayoutJson('{}').layout, { ...DEFAULT_LAYOUT });
    const record = { width: 512, inspector: false, tasks: true };
    assert.deepEqual(parseLayoutRecord(record).layout, record);
    assert.deepEqual(JSON.parse(serializeLayout(record)), record);
  });
});

describe('unknown-field preservation (ST-03/G-43, A-01)', () => {
  it('extra fields are ignored for derivation and preserved on write', () => {
    const parsed = parseLayoutJson('{"width":500,"percent":62,"shell":{"x":1}}');
    assert.deepEqual(parsed.layout, { width: 500, inspector: true, tasks: true });
    assert.deepEqual(parsed.unknownFields, { percent: 62, shell: { x: 1 } });
    const written = JSON.parse(
      serializeLayout({ width: 640, inspector: false, tasks: true }, parsed.unknownFields),
    );
    assert.deepEqual(written, { percent: 62, shell: { x: 1 }, width: 640, inspector: false, tasks: true });
  });

  it('known fields win over a colliding unknown key on write', () => {
    const written = JSON.parse(
      serializeLayout({ width: 400, inspector: true, tasks: true }, { width: 999 }),
    );
    assert.equal(written.width, 400);
  });
});

describe('layout patch semantics', () => {
  it('clamps finite width, applies boolean flags, keeps current on wrong types', () => {
    const current = { width: 460, inspector: true, tasks: true };
    assert.deepEqual(normalizeLayoutPatch(current, { width: 5000 }), {
      width: 760,
      inspector: true,
      tasks: true,
    });
    assert.deepEqual(normalizeLayoutPatch(current, { width: 'x', inspector: 1 }), current);
    assert.equal(normalizeLayoutPatch(current, { width: 460 }), current);
    assert.equal(normalizeLayoutPatch(current, null), current);
    assert.deepEqual(normalizeLayoutPatch(current, { tasks: false }), {
      width: 460,
      inspector: true,
      tasks: false,
    });
  });
});

describe('profile ids (ST-21)', () => {
  it('layout/keymap keys are profile-tagged with the frozen prefixes', () => {
    assert.equal(layoutKeyForProfile('acct-a'), 'redchats:code-layout:v1:acct-a');
    assert.equal(keymapKeyForProfile('acct-a'), 'redchats:code-keymap:v1:acct-a');
  });

  it('desktop-local profile is rejected and never instantiated', () => {
    assert.ok(captureError(() => assertLiveProfile('redchats:desktop-local:v1')).message.includes('rejected'));
    assert.ok(captureError(() => layoutKeyForProfile('redchats:desktop-local:v1')).message.includes('rejected'));
    assert.ok(captureError(() => assertLiveProfile('')).message.includes('non-empty'));
    assert.equal(assertLiveProfile('acct-123'), 'acct-123');
  });
});

describe('chord normalization + reserved strokes (K8)', () => {
  it('canonicalizes case, aliases, and modifier order', () => {
    assert.equal(normalizeChord('Ctrl+Shift+K'), 'ctrl+shift+k');
    assert.equal(normalizeChord('shift+control+k'), 'ctrl+shift+k');
    assert.equal(normalizeChord('CMD+P'), 'meta+p');
    assert.equal(normalizeChord('Esc'), 'escape');
    assert.equal(normalizeChord('option+x'), 'alt+x');
    assert.equal(normalizeChord('k'), 'k');
  });

  it('rejects multi-stroke, empty, dangling-modifier, and junk chords', () => {
    assert.equal(normalizeChord('ctrl+k ctrl+c'), null);
    assert.equal(normalizeChord(''), null);
    assert.equal(normalizeChord('ctrl+'), null);
    assert.equal(normalizeChord('ctrl'), null);
    assert.equal(normalizeChord('ctrl+ctrl+k'), null);
    assert.equal(normalizeChord(42), null);
    assert.equal(normalizeChord(null), null);
  });

  it('reserves Esc, Ctrl+C, and Ctrl+D in every spelling', () => {
    for (const chord of ['Esc', 'escape', 'ESCAPE', 'Ctrl+C', 'control+c', 'CTRL+D', 'ctrl+shift+escape']) {
      assert.ok(isReservedChord(chord), chord);
    }
    for (const chord of ['ctrl+k', 'meta+c', 'c', 'ctrl+shift+c']) {
      assert.equal(isReservedChord(chord), false, chord);
    }
  });
});

describe('keymapOverrides validation (ST-22, A-11)', () => {
  it('drops malformed/reserved entries per entry, keeps valid siblings', () => {
    const result = validateKeymapOverrides({
      'palette.open': 'ctrl+shift+k',
      'quit.now': 'Escape',
      'copy.path': 'Ctrl+C',
      'eof.signal': 'ctrl+d',
      'bad.chord': 'ctrl+',
      'wrong.type': 42,
      'seq.chord': 'ctrl+k ctrl+c',
    });
    assert.deepEqual(result.overrides, { 'palette.open': 'ctrl+shift+k' });
    const reasons = result.dropped.map((entry) => `${entry.actionId}:${entry.reason}`);
    assert.ok(reasons.includes('quit.now:reserved-chord'));
    assert.ok(reasons.includes('copy.path:reserved-chord'));
    assert.ok(reasons.includes('eof.signal:reserved-chord'));
    assert.ok(reasons.includes('bad.chord:invalid-chord'));
    assert.ok(reasons.includes('wrong.type:wrong-typed'));
    assert.ok(reasons.includes('seq.chord:invalid-chord'));
  });

  it('rejects same-context conflicts naming the conflicting action; other contexts allowed', () => {
    const bindings = [
      { actionId: 'quick.open', chord: 'ctrl+p', context: 'global' },
      { actionId: 'panel.toggle', chord: 'ctrl+p', context: 'composer' },
    ];
    const conflict = validateKeymapOverrides({ 'palette.open': 'ctrl+p' }, [
      ...bindings,
      { actionId: 'palette.open', chord: 'ctrl+shift+p', context: 'global' },
    ]);
    assert.deepEqual(conflict.overrides, {});
    assert.equal(conflict.dropped[0]?.reason, 'conflict');
    assert.equal(conflict.dropped[0]?.conflictingActionId, 'quick.open');

    const otherContext = validateKeymapOverrides({ 'panel.toggle': 'ctrl+p' }, bindings);
    assert.deepEqual(otherContext.overrides, { 'panel.toggle': 'ctrl+p' });
  });

  it('duplicate chords inside the record: first claim wins', () => {
    const result = validateKeymapOverrides({ a: 'ctrl+k', b: 'CTRL+K' });
    assert.deepEqual(result.overrides, { a: 'ctrl+k' });
    assert.equal(result.dropped[0]?.conflictingActionId, 'a');
  });

  it('stored wrapper parses tolerantly; absent/malformed reads as no overrides', () => {
    assert.deepEqual(parseKeymapOverridesJson('{"overrides":{"a":"ctrl+k","b":"esc"}}'), {
      a: 'ctrl+k',
    });
    assert.deepEqual(parseKeymapOverridesJson('{bad'), {});
    assert.deepEqual(parseKeymapOverridesJson(null), {});
    assert.deepEqual(parseKeymapOverridesJson('{"overrides":"nope"}'), {});
    assert.deepEqual(JSON.parse(serializeKeymapOverrides({ a: 'CTRL+K', b: 'esc' })), {
      overrides: { a: 'ctrl+k' },
    });
  });
});
