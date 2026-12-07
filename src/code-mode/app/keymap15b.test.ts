// Hand-authored oracles for 15b: pure dispatch matrix (context x surface
// x chord), K3 approval-key mirror of DecisionCard, K5 composer chords,
// K6 pane tabs + roving, K4 palette query, K7 cheatsheet generation, and
// the every-row disposition audit. DOM wiring is tsc/build-only here.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bindingTable, codeBindings, menus } from '../../host/menuItems.ts';
import { rovingTabIndex } from './frame/RegionLayout.ts';
import {
  bindingContextForTarget, buildCheatsheetGroups, chordFromKeyEvent, cycleNext,
  decideApprovalKey, decideDispatch, detectPrimary, filterPaletteCommands, formatChord,
  isTextFieldTarget, movePaletteSelection, paletteEntries, paneTabIndex,
  resolveEffectiveChord, PLATFORM_TEXT_SECTION,
  type BindingContext, type DispatchContext, type KeyChordEvent,
} from './keymap.ts';
const ctx = (surface: DispatchContext['surface'], context: BindingContext, extra: Partial<DispatchContext> = {}): DispatchContext => ({ surface, context, ...extra });
const ev = (key: string, mods: Partial<KeyChordEvent> = {}): KeyChordEvent => ({ key, ...mods });
const ctrl = (key: string, extra: Partial<KeyChordEvent> = {}): KeyChordEvent => ev(key, { ctrlKey: true, ...extra });
describe('K1/K4 context-aware dispatch matrix (surface x context x chord)', () => {
  it('Ctrl+N fires the chat action on chat surfaces, never in Code', () => {
    assert.equal(decideDispatch(ctrl('n'), ctx('chat', 'chat'))?.actionId, 'file.new-chat');
    assert.equal(decideDispatch(ctrl('n'), ctx('temporary', 'chat'))?.actionId, 'file.new-chat');
    assert.equal(decideDispatch(ctrl('n'), ctx('code', 'code')), null);
    assert.equal(decideDispatch(ctrl('n'), ctx('code', 'composer')), null);
  });
  it('same chord, different contexts: model cycle (code) vs shortcuts (chat)', () => {
    assert.equal(decideDispatch(ctrl('/'), ctx('code', 'code'))?.actionId, 'model.cycle');
    assert.equal(decideDispatch(ctrl('/'), ctx('chat', 'chat'))?.actionId, 'help.keyboard-shortcuts');
    assert.equal(decideDispatch(ctrl('/'), ctx('code', 'composer'))?.actionId, 'model.cycle');
  });
  it('global rows fire everywhere; code chords never fire on chat', () => {
    for (const surface of ['chat', 'temporary', 'code'] as const) {
      const context = surface === 'code' ? 'code' as BindingContext : 'chat' as BindingContext;
      assert.equal(decideDispatch(ctrl('w'), ctx(surface, context))?.actionId, 'window.close', surface);
      assert.equal(decideDispatch(ev('F11'), ctx(surface, context))?.actionId, 'view.fullscreen', surface);
    }
    assert.equal(decideDispatch(ctrl('p'), ctx('chat', 'chat')), null);
    assert.equal(decideDispatch(ctrl('P', { shiftKey: true }), ctx('chat', 'chat')), null);
    assert.equal(decideDispatch(ctrl('p'), ctx('code', 'code'))?.actionId, 'quick-open.open');
    assert.equal(decideDispatch(ctrl('P', { shiftKey: true }), ctx('code', 'code'))?.actionId, 'command-palette.open');
  });
  it('guards + platform keys: repeat/composing/defaultPrevented/plain/editor never dispatch', () => {
    assert.equal(decideDispatch(ctrl('n', { repeat: true }), ctx('chat', 'chat')), null);
    assert.equal(decideDispatch(ctrl('n', { isComposing: true }), ctx('chat', 'chat')), null);
    assert.equal(decideDispatch(ctrl('n', { defaultPrevented: true }), ctx('chat', 'chat')), null);
    assert.equal(decideDispatch(ev('n'), ctx('chat', 'chat')), null);
    assert.equal(decideDispatch(ev('Escape'), ctx('chat', 'chat')), null);
    for (const key of ['a', 'e', 'k', 'u', 'z', 'x', 'v']) {
      assert.equal(decideDispatch(ctrl(key), ctx('chat', 'editor')), null, `ctrl+${key}`);
      assert.equal(decideDispatch(ctrl(key), ctx('code', 'editor')), null, `ctrl+${key} code`);
    }
    // Spec conflict, preserved: frozen host table binds Ctrl+W to global
    // Close Window, shadowing the K10 platform delete-word key in fields.
    assert.equal(decideDispatch(ctrl('w'), ctx('code', 'editor'))?.actionId, 'window.close');
  });
  it('overrides rebind dispatch; reserved ignored; primary is platform-parameterized; approval-top gates', () => {
    const overrides = { 'quick-open.open': 'ctrl+shift+o' };
    assert.equal(decideDispatch(ctrl('O', { shiftKey: true }), ctx('code', 'code'), { overrides })?.actionId, 'quick-open.open');
    assert.equal(decideDispatch(ctrl('p'), ctx('code', 'code'), { overrides }), null);
    assert.equal(decideDispatch(ctrl('p'), ctx('code', 'code'), { overrides: { 'quick-open.open': 'Escape' } })?.actionId, 'quick-open.open');
    assert.equal(detectPrimary('MacIntel'), 'meta');
    assert.equal(detectPrimary('Linux x86_64'), 'ctrl');
    assert.equal(decideDispatch(ev('p', { metaKey: true }), ctx('code', 'code'), { primary: 'meta' })?.actionId, 'quick-open.open');
    assert.equal(decideDispatch(ev('p', { metaKey: true }), ctx('code', 'code'), { primary: 'ctrl' }), null);
    assert.equal(decideDispatch(ctrl('P', { shiftKey: true }), ctx('code', 'code', { approvalTop: true })), null);
    assert.equal(decideDispatch(ctrl('w'), ctx('code', 'approval', { approvalTop: true }))?.actionId, 'window.close');
    assert.equal(chordFromKeyEvent(ctrl('{', { code: 'BracketLeft', shiftKey: true })), 'ctrl+shift+[');
    assert.equal(chordFromKeyEvent(ev('Tab', { shiftKey: true })), 'shift+tab');
    assert.equal(chordFromKeyEvent(ev('Control', { ctrlKey: true })), null);
    assert.equal(decideDispatch(ctrl('{', { code: 'BracketLeft', shiftKey: true }), ctx('chat', 'chat'))?.actionId, 'view.previous-chat');
  });
});
describe('K5 composer chords (conversation-owned execution; global seam gates)', () => {
  it('Shift+Tab cycles mode only in the composer, never while busy/approval-top', () => {
    const shiftTab = ev('Tab', { shiftKey: true });
    assert.equal(decideDispatch(shiftTab, ctx('code', 'composer'))?.actionId, 'composer.mode-cycle');
    assert.equal(decideDispatch(shiftTab, ctx('code', 'composer', { busy: true })), null);
    assert.equal(decideDispatch(shiftTab, ctx('code', 'composer', { approvalTop: true })), null);
    assert.equal(decideDispatch(shiftTab, ctx('code', 'editor')), null);
    assert.equal(decideDispatch(shiftTab, ctx('chat', 'chat')), null);
    const modes = ['ask', 'plan', 'build'] as const;
    assert.equal(cycleNext('ask', modes), 'plan');
    assert.equal(cycleNext('plan', modes), 'build');
    assert.equal(cycleNext('build', modes), 'ask');
    assert.equal(cycleNext(undefined, modes), 'ask');
    assert.equal(cycleNext('ask', []), undefined);
  });
  it('Cmd/Ctrl+Enter is the steer row; Ctrl+R history search; Ctrl+O expand-all', () => {
    assert.equal(decideDispatch(ctrl('Enter'), ctx('code', 'composer'))?.actionId, 'composer.steer');
    assert.equal(decideDispatch(ctrl('Enter'), ctx('code', 'code')), null);
    assert.equal(decideDispatch(ctrl('r'), ctx('code', 'composer'))?.actionId, 'composer.history-search');
    assert.equal(decideDispatch(ctrl('r'), ctx('code', 'code')), null);
    assert.equal(decideDispatch(ctrl('o'), ctx('code', 'code'))?.actionId, 'transcript.expand-all');
    assert.equal(decideDispatch(ctrl('o'), ctx('code', 'composer'))?.actionId, 'transcript.expand-all');
    assert.equal(decideDispatch(ctrl('o'), ctx('chat', 'chat')), null);
    assert.equal(decideDispatch(ev('o', { metaKey: true }), ctx('code', 'code'), { primary: 'meta' })?.actionId, 'transcript.expand-all');
  });
});
describe('K3 approval keys (pure mirror of DecisionCard)', () => {
  const base = { inTextField: false, optionCount: 4, selected: 0 };
  it('digits 1-4 SELECT only, never confirm; Enter submits; clamps hold', () => {
    assert.deepEqual(decideApprovalKey(ev('3'), base), { type: 'select', index: 2 });
    assert.deepEqual(decideApprovalKey(ev('1'), { ...base, selected: 2 }), { type: 'select', index: 0 });
    assert.deepEqual(decideApprovalKey(ev('Enter'), { ...base, selected: 2 }), { type: 'submit', index: 2 });
    assert.deepEqual(decideApprovalKey(ev('4'), { ...base, optionCount: 3 }), { type: 'select', index: 2 });
    assert.deepEqual(decideApprovalKey(ev('ArrowUp'), base), { type: 'move', index: 0 });
    assert.deepEqual(decideApprovalKey(ev('ArrowDown'), { ...base, selected: 3 }), { type: 'move', index: 3 });
    assert.deepEqual(decideApprovalKey(ev('ArrowDown'), { ...base, selected: 1 }), { type: 'move', index: 2 });
  });
  it('digits inside the reason/target field type text; Esc still skips there', () => {
    const inField = { inTextField: true, optionCount: 4, selected: 0 };
    assert.deepEqual(decideApprovalKey(ev('2'), inField), { type: 'type' });
    assert.deepEqual(decideApprovalKey(ev('x'), inField), { type: 'type' });
    assert.deepEqual(decideApprovalKey(ev('Escape'), inField), { type: 'skip' });
    assert.deepEqual(decideApprovalKey(ev('Escape'), base), { type: 'skip' });
  });
  it('IME/repeat/defaultPrevented guards suppress every approval key', () => {
    assert.deepEqual(decideApprovalKey(ev('Enter', { isComposing: true }), base), { type: 'none' });
    assert.deepEqual(decideApprovalKey(ev('2', { repeat: true }), base), { type: 'none' });
    assert.deepEqual(decideApprovalKey(ev('Enter', { defaultPrevented: true }), base), { type: 'none' });
    assert.deepEqual(decideApprovalKey({ key: 'Enter', keyCode: 229 }, base), { type: 'none' });
    assert.deepEqual(decideApprovalKey(ev('x'), base), { type: 'none' });
  });
});
describe('K6 pane tabs + SurfaceHost roving consumption', () => {
  it('Ctrl+1..6 dispatch to pane.tab.N only in code, mapping to index N-1; roving wraps', () => {
    for (let n = 1; n <= 6; n += 1) {
      const decision = decideDispatch(ctrl(String(n)), ctx('code', 'list'));
      assert.equal(decision?.actionId, `pane.tab.${n}`);
      assert.equal(paneTabIndex(decision!.actionId), n - 1);
      assert.equal(decideDispatch(ctrl(String(n)), ctx('chat', 'chat')), null);
    }
    assert.equal(paneTabIndex('quick-open.open'), null);
    assert.equal(paneTabIndex('pane.tab.9'), null);
    assert.equal(rovingTabIndex(0, 'ArrowRight', 6), 1);
    assert.equal(rovingTabIndex(0, 'ArrowLeft', 6), 5);
    assert.equal(rovingTabIndex(3, 'Home', 6), 0);
    assert.equal(rovingTabIndex(3, 'End', 6), 5);
    assert.equal(rovingTabIndex(3, 'x', 6), 3);
    assert.equal(rovingTabIndex(0, 'ArrowRight', 0), -1);
  });
});
describe('target classification for DOM wiring (structural fakes)', () => {
  const fake = (init: { tagName?: string; attrs?: Record<string, string>; tablist?: boolean }) => ({
    tagName: init.tagName,
    closest: (sel: string) => {
      if (sel === '[data-binding-context]' && init.attrs?.['data-binding-context']) return { getAttribute: () => init.attrs!['data-binding-context'] };
      if (sel === '[role="tablist"]' && init.tablist === true) return { getAttribute: () => null };
      return null;
    },
  });
  it('textarea/input/tablist/declared classification; text-field detection', () => {
    assert.equal(bindingContextForTarget(fake({ tagName: 'TEXTAREA' }), 'code'), 'composer');
    assert.equal(bindingContextForTarget(fake({ tagName: 'TEXTAREA' }), 'chat'), 'chat');
    assert.equal(bindingContextForTarget(fake({ tagName: 'INPUT' }), 'code'), 'editor');
    assert.equal(bindingContextForTarget(fake({ tagName: 'DIV' }), 'code'), 'code');
    assert.equal(bindingContextForTarget(null, 'chat'), 'chat');
    assert.equal(bindingContextForTarget(fake({ tagName: 'BUTTON', tablist: true }), 'code'), 'list');
    assert.equal(bindingContextForTarget(fake({ tagName: 'TEXTAREA', attrs: { 'data-binding-context': 'approval' } }), 'code'), 'approval');
    assert.equal(bindingContextForTarget(fake({ tagName: 'DIV', attrs: { 'data-binding-context': 'bogus' } }), 'code'), 'code');
    assert.equal(isTextFieldTarget(fake({ tagName: 'TEXTAREA' })), true);
    assert.equal(isTextFieldTarget({ tagName: 'DIV', isContentEditable: true }), true);
    assert.equal(isTextFieldTarget(fake({ tagName: 'BUTTON' })), false);
    assert.equal(isTextFieldTarget(null), false);
  });
});
describe('dispatch audit: every bindingTable row has a disposition', () => {
  const codeFor: Record<string, string> = { '[': 'BracketLeft', ']': 'BracketRight', '=': 'Equal', '-': 'Minus', '/': 'Slash', ',': 'Comma' };
  const eventForChord = (chord: string): KeyChordEvent => {
    const parts = chord.split('+'); const token = parts[parts.length - 1]!; const mods = new Set(parts.slice(0, -1));
    const key = token === 'enter' ? 'Enter' : token === 'tab' ? 'Tab' : token === 'f11' ? 'F11' :
      token.length === 1 && /[a-z]/.test(token) && mods.has('shift') ? token.toUpperCase() : token;
    return { key, ...(codeFor[token] !== undefined ? { code: codeFor[token] } : {}),
      ctrlKey: mods.has('ctrl'), metaKey: mods.has('meta'), altKey: mods.has('alt'), shiftKey: mods.has('shift') };
  };
  it('unbound rows stay unbound with reasons; editor rows stay platform-native', () => {
    const unbound = bindingTable.filter((r) => r.unboundReason !== undefined);
    assert.equal(unbound.length, 3);
    for (const row of unbound) {
      assert.equal(row.dispatch, 'unbound', row.id);
      assert.equal(resolveEffectiveChord(row, {}, 'ctrl'), null, row.id);
    }
    const editorChords = bindingTable.filter((r) => r.context === 'editor' && r.shortcut !== undefined);
    assert.equal(editorChords.length, 6); // undo redo cut copy paste select-all
    for (const row of editorChords) assert.equal(decideDispatch(eventForChord(resolveEffectiveChord(row, {}, 'ctrl')!), ctx('code', 'editor')), null, row.id);
  });
  it('every other chorded row fires in its declared context; chordless rows are menu-only', () => {
    const menuOnly = ['file.new-project', 'help.help-center', 'help.report-problem', 'help.about'];
    const menuIds = new Set(Object.values(menus).flat().map((m) => m.id));
    let fired = 0;
    for (const row of bindingTable) {
      const chord = resolveEffectiveChord(row, {}, 'ctrl');
      if (row.unboundReason !== undefined || row.context === 'editor') continue;
      if (chord === null) {
        assert.ok(menuOnly.includes(row.id), `${row.id} chordless but not menu-only-expected`);
        assert.ok(menuIds.has(row.id), `${row.id} must exist as a clickable menu item`);
        continue;
      }
      const surface = row.context === 'chat' ? 'chat' : 'code';
      const context: BindingContext = row.context === 'global' ? surface : row.context;
      assert.equal(decideDispatch(eventForChord(chord), ctx(surface, context))?.actionId, row.id, `${row.id} (${chord} in ${surface}/${context})`);
      fired += 1;
    }
    // 43 rows = fired + 3 unbound + 7 editor (incl. chordless edit.delete) + 4 chordless menu rows.
    assert.equal(fired, bindingTable.length - 3 - 7 - 4);
    assert.deepEqual(codeBindings.filter((r) => !r.shortcut && !r.chord).map((r) => r.id), []);
  });
});
describe('K4 palette pure logic (entries + query + navigation)', () => {
  const codeEntries = paletteEntries('ctrl');
  it('code palette lists code-surface commands only; chat palette lists chat commands only', () => {
    const ids = codeEntries.map((e) => e.id);
    assert.equal(codeEntries.length, 21);
    for (const id of ['quick-open.open', 'command-palette.open', 'model.cycle', 'composer.mode-cycle',
      'composer.steer', 'composer.history-search', 'transcript.expand-all', 'pane.tab.1', 'window.close']) assert.ok(ids.includes(id), id);
    for (const id of ['file.new-chat', 'edit.undo', 'os.launcher-search', 'help.keyboard-shortcuts']) assert.ok(!ids.includes(id), id);
    const palette = codeEntries.find((e) => e.id === 'command-palette.open')!;
    assert.equal(palette.chord, 'ctrl+shift+p');
    assert.equal(palette.displayChord, 'Ctrl+Shift+P');
    const chatIds = paletteEntries('ctrl', {}, 'chat').map((e) => e.id);
    assert.ok(chatIds.includes('file.new-chat'));
    assert.ok(!chatIds.includes('quick-open.open'));
    assert.ok(!chatIds.includes('transcript.expand-all'));
  });
  it('query semantics + navigation wrapping', () => {
    assert.equal(filterPaletteCommands('', codeEntries).length, codeEntries.length);
    assert.equal(filterPaletteCommands('palette', codeEntries)[0]?.id, 'command-palette.open');
    assert.equal(filterPaletteCommands('cycle model', codeEntries)[0]?.id, 'model.cycle');
    assert.ok(filterPaletteCommands('cmdpal', codeEntries).some((e) => e.id === 'command-palette.open'));
    assert.deepEqual(filterPaletteCommands('zzqqxx', codeEntries), []);
    assert.ok(filterPaletteCommands('ctrl+o', codeEntries).some((e) => e.id === 'transcript.expand-all'));
    assert.equal(movePaletteSelection(0, 'ArrowUp', 5), 4);
    assert.equal(movePaletteSelection(4, 'ArrowDown', 5), 0);
    assert.equal(movePaletteSelection(2, 'Home', 5), 0);
    assert.equal(movePaletteSelection(2, 'End', 5), 4);
    assert.equal(movePaletteSelection(2, 'x', 5), 2);
    assert.equal(movePaletteSelection(0, 'ArrowDown', 0), 0);
  });
});
describe('K7 cheatsheet generation (counts per context from the table)', () => {
  const countByContext = (surface: 'code' | 'chat') => {
    const out: Record<string, number> = {};
    for (const group of buildCheatsheetGroups('ctrl', {}, surface)) out[group.context] = group.rows.length;
    return out;
  };
  it('code surface hand-oracle counts (incl. 3 unbound global rows); chat counts', () => {
    assert.deepEqual(countByContext('code'), { global: 11, code: 4, composer: 3, list: 6, editor: 7 });
    assert.deepEqual(countByContext('chat'), { global: 11, chat: 12, editor: 7 });
    const groups = buildCheatsheetGroups('ctrl', {}, 'code');
    assert.equal(groups[0]?.context, 'global');
    const unbound = groups.flatMap((g) => g.rows).filter((r) => r.unboundReason !== undefined);
    assert.equal(unbound.length, 3);
    for (const row of unbound) assert.equal(row.chord, null, row.id);
  });
  it('effective overrides render the dispatched chord; platform section is the exact K10 constant', () => {
    const row = buildCheatsheetGroups('ctrl', { 'quick-open.open': 'ctrl+shift+o' }, 'code')
      .flatMap((g) => g.rows).find((r) => r.id === 'quick-open.open')!;
    assert.equal(row.chord, 'ctrl+shift+o');
    assert.equal(row.displayChord, 'Ctrl+Shift+O');
    assert.equal(formatChord('meta+shift+p'), 'Cmd+Shift+P');
    assert.equal(formatChord('shift+tab'), 'Shift+Tab');
    const expected = 'Text editing (platform-defined, not guaranteed):\n' +
      'Ctrl+A start of line · Ctrl+E end of line · Ctrl+K kill to end of line · Ctrl+U kill to start of line · Ctrl+W delete word\n' +
      'Shift+Enter new line in the composer · Ctrl+J new line in the composer\n' +
      'These keys are supplied by the platform/webview and are not intercepted by the app. No vim or emacs application editing mode exists.\n';
    assert.equal(PLATFORM_TEXT_SECTION, expected);
  });
});
