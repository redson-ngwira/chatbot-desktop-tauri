// Hand-authored oracles for 15a: K2 stack precedence + Esc-ladder
// cross-product (keyboard acceptance 2, pure half), K9 successor matrix
// (acceptance 5, pure half), K1 table preservation (every pre-15a menu
// row still present with its label/shortcut/action), and K8-seed chord
// projection consumed by the ST-22 validator in store/preferences.ts.
// DOM focus behaviour lives in SurfaceStack.tsx (thin edge, tsc/build
// only — node:test does not render JSX).

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bindingTable, codeBindings, menus, type BindingContext } from '../../host/menuItems.ts';
import { validateKeymapOverrides } from '../store/preferences.ts';
import {
  decideEscape, defaultChordFor, keymapBindingsForValidation, popSurface,
  pushSurface, rankOf, receivesKeys, resolveEffectiveChord, successorFocusId,
  topSurface, type SurfaceEntry,
} from './keymap.ts';

const composer: SurfaceEntry = { id: 'composer', kind: 'composer' };
const mention: SurfaceEntry = { id: 'mention', kind: 'mention' };
const approval: SurfaceEntry = { id: 'approval', kind: 'approval' };

describe('K2 normative precedence (composer < mention/search < approval < recovered/plan-approval)', () => {
  it('ranks the tiers, ties sharing a rank within a tier', () => {
    assert.ok(rankOf('composer') < rankOf('mention'));
    assert.equal(rankOf('mention'), rankOf('search'));
    assert.ok(rankOf('search') < rankOf('approval'));
    assert.ok(rankOf('approval') < rankOf('recovered'));
    assert.equal(rankOf('recovered'), rankOf('plan-approval'));
  });

  it('only the top surface receives keys, whatever was pushed first', () => {
    let stack = pushSurface([], composer);
    assert.equal(receivesKeys(stack, 'composer'), true);
    stack = pushSurface(stack, approval);
    stack = pushSurface(stack, mention);
    assert.equal(topSurface(stack)?.id, 'approval');
    assert.equal(receivesKeys(stack, 'approval'), true);
    assert.equal(receivesKeys(stack, 'mention'), false);
    assert.equal(receivesKeys(stack, 'composer'), false);
    stack = pushSurface(stack, { id: 'recovered', kind: 'recovered' });
    assert.equal(topSurface(stack)?.id, 'recovered');
  });

  it('within a tier the most recent push is top; re-push moves to top', () => {
    let stack = pushSurface(pushSurface([], { id: 'm1', kind: 'mention' }), { id: 's1', kind: 'search' });
    assert.equal(topSurface(stack)?.id, 's1');
    stack = pushSurface(stack, { id: 'm1', kind: 'mention' });
    assert.equal(topSurface(stack)?.id, 'm1');
    assert.equal(stack.length, 2);
  });

  it('push/pop are immutable; popping an unknown id keeps the reference', () => {
    const before = pushSurface([], composer);
    const after = popSurface(before, 'composer');
    assert.equal(before.length, 1);
    assert.equal(after.length, 0);
    assert.equal(popSurface(before, 'nope'), before);
    assert.equal(topSurface([]), null);
  });
});

describe('K2 Escape ladder cross-product (acceptance 2)', () => {
  // menuOpen x {approval-top, composer-top} x {busy, idle} x {empty, non-empty}
  const cells: Array<{
    top: SurfaceEntry[]; busy: boolean; empty: boolean; expected: string;
  }> = [
    // Non-menu expectations; the loop below also asserts menuOpen=true
    // closes the menu only, in every one of these cells.
    // approval top, no menu: declared skip, busy/empty never fall through.
    { top: [composer, approval], busy: true, empty: true, expected: 'skip-approval' },
    { top: [composer, approval], busy: true, empty: false, expected: 'skip-approval' },
    { top: [composer, approval], busy: false, empty: true, expected: 'skip-approval' },
    { top: [composer, approval], busy: false, empty: false, expected: 'skip-approval' },
    // composer top, no menu.
    { top: [composer], busy: true, empty: true, expected: 'stop-run' },
    { top: [composer], busy: true, empty: false, expected: 'stop-run' },
    { top: [composer], busy: false, empty: false, expected: 'clear-to-draft-echo' },
    { top: [composer], busy: false, empty: true, expected: 'blur-composer' },
  ];

  it('enumerates all 16 menu x top x busy x empty cells', () => {
    for (const cell of cells) {
      for (const menuOpen of [false, true]) {
        const expected = menuOpen ? 'close-menu' : cell.expected;
        const decision = decideEscape(cell.top, { menuOpen, busy: cell.busy, composerEmpty: cell.empty });
        assert.equal(decision.outcome, expected,
          `menu=${menuOpen} top=${cell.top.at(-1)?.kind} busy=${cell.busy} empty=${cell.empty}`);
      }
    }
  });

  it('mention/search close; recovered/plan approvals skip; empty stack is none', () => {
    const idle = { menuOpen: false, busy: false, composerEmpty: false };
    assert.equal(decideEscape([composer, mention], idle).outcome, 'close-surface');
    assert.equal(decideEscape([composer, { id: 's', kind: 'search' }], idle).outcome, 'close-surface');
    assert.equal(decideEscape([composer, { id: 'r', kind: 'recovered' }], idle).outcome, 'skip-approval');
    assert.equal(decideEscape([composer, { id: 'p', kind: 'plan-approval' }], idle).outcome, 'skip-approval');
    assert.deepEqual(decideEscape([], idle), { outcome: 'none', surfaceId: null });
    assert.equal(decideEscape([composer, approval], idle).surfaceId, 'approval');
  });
});

describe('K9 successor-after-disappearance matrix', () => {
  const at = (ids: string[]) => ids.map((id) => ({ id }));

  it('next sibling wins; disabled/disconnected siblings are skipped', () => {
    assert.equal(successorFocusId('b', at(['a', 'b', 'c']), 'composer'), 'c');
    assert.equal(successorFocusId('b', [
      { id: 'a' }, { id: 'b' }, { id: 'c', disabled: true }, { id: 'd' },
    ], 'composer'), 'd');
    assert.equal(successorFocusId('b', [
      { id: 'a' }, { id: 'b' }, { id: 'c', connected: false },
    ], 'composer'), 'a');
  });

  it('falls back to previous sibling, then the named fallback', () => {
    assert.equal(successorFocusId('c', at(['a', 'b', 'c']), 'composer'), 'b');
    assert.equal(successorFocusId('a', at(['a']), 'composer'), 'composer');
    assert.equal(successorFocusId('gone', at(['a', 'b']), 'composer'), 'a');
    assert.equal(successorFocusId('gone', [], 'composer'), 'composer');
    assert.equal(successorFocusId('a', [{ id: 'a' }, { id: 'b', disabled: true }], 'composer'), 'composer');
  });
});

describe('K1 binding table: preservation + contexts + ids', () => {
  // Hand-copied oracle of every pre-15a row: label | shortcut | action.
  const original: Array<[string, string | undefined, string | undefined]> = [
    ['New Chat', 'N', 'new-chat'],
    ['New Temporary Chat', 'Shift+N', undefined],
    ['New Project…', undefined, 'new-project'],
    ['Settings', ',', 'settings'],
    ['Close Window', 'W', undefined],
    ['Quit', 'Q', undefined],
    ['Undo', 'Z', undefined], ['Redo', 'Shift+Z', undefined], ['Cut', 'X', undefined],
    ['Copy', 'C', undefined], ['Paste', 'V', undefined], ['Delete', undefined, undefined],
    ['Select All', 'A', undefined],
    ['Toggle Sidebar', 'Shift+S', 'toggle-sidebar'],
    ['Find', 'F', 'find'],
    ['Previous Chat', 'Shift+[', 'previous-chat'],
    ['Next Chat', 'Shift+]', 'next-chat'],
    ['Back', '[', 'back'], ['Forward', ']', 'forward'],
    ['Zoom In', '=', undefined], ['Zoom Out', '-', undefined], ['Actual Size', '0', undefined],
    ['Toggle Full Screen', 'F11', undefined],
    ['Help Center', undefined, 'help'],
    ['Keyboard Shortcuts', '/', 'shortcuts'],
    ['Report a Problem', undefined, 'report'],
    ['About Redchats', undefined, 'about'],
  ];

  it('every pre-15a menu row survives unchanged (label/shortcut/action)', () => {
    const rows = Object.values(menus).flat();
    assert.equal(rows.length, original.length);
    for (const [label, shortcut, action] of original) {
      const row = rows.find((item) => item.label === label)!;
      assert.ok(row, `missing menu row ${label}`);
      assert.equal(row.shortcut, shortcut, label);
      assert.equal(row.action, action, label);
    }
  });

  it('all rows carry unique stable ids and a declared context; no vim context', () => {
    const contexts: BindingContext[] =
      ['global', 'chat', 'code', 'composer', 'approval', 'list', 'editor'];
    const ids = new Set<string>();
    for (const row of bindingTable) {
      assert.ok(row.id.length > 0, row.label);
      assert.ok(!ids.has(row.id), `duplicate id ${row.id}`);
      ids.add(row.id);
      assert.ok(contexts.includes(row.context), `${row.id} context ${row.context}`);
    }
    assert.equal(contexts.includes('vim' as BindingContext), false);
  });

  it('⌘/Ctrl+1…6 pane rows are recorded once, in the list context', () => {
    for (let n = 1; n <= 6; n += 1) {
      const row = bindingTable.find((item) => item.id === `pane.tab.${n}`)!;
      assert.ok(row, `pane.tab.${n}`);
      assert.equal(row.shortcut, String(n));
      assert.equal(row.context, 'list');
      assert.equal(row.surface, 'code');
    }
    assert.equal(codeBindings.filter((row) => row.id.startsWith('pane.tab.')).length, 6);
  });

  it('same chord in different contexts is allowed (model.cycle vs shortcuts)', () => {
    const cycle = bindingTable.find((row) => row.id === 'model.cycle')!;
    const shortcuts = bindingTable.find((row) => row.id === 'help.keyboard-shortcuts')!;
    assert.ok(cycle); assert.ok(shortcuts);
    assert.equal(cycle.shortcut, '/');
    assert.equal(shortcuts.shortcut, '/');
    assert.equal(cycle.context, 'code');
    assert.equal(shortcuts.context, 'chat');
  });

  it('OS-reserved rows are recorded unbound with a reason, never bound', () => {
    const unbound = bindingTable.filter((row) => row.unboundReason !== undefined);
    assert.ok(unbound.length >= 2);
    for (const row of unbound) {
      assert.equal(row.dispatch, 'unbound', row.id);
      assert.ok(row.unboundReason!.length > 0, row.id);
      assert.equal(defaultChordFor(row, 'ctrl'), null, row.id);
    }
  });
});

describe('K8 seed: ST-22 validation consumes the K1 projection', () => {
  const bindings = keymapBindingsForValidation('ctrl');
  const byId = (id: string) => bindings.find((binding) => binding.actionId === id);

  it('projects primary-modifier suffixes to canonical chords', () => {
    assert.equal(byId('file.new-chat')?.chord, 'ctrl+n');
    assert.equal(byId('command-palette.open')?.chord, 'ctrl+shift+p');
    assert.equal(byId('view.fullscreen')?.chord, 'f11');
    assert.equal(byId('pane.tab.3')?.chord, 'ctrl+3');
    assert.equal(byId('composer.mode-cycle')?.chord, 'shift+tab');
    assert.equal(byId('os.launcher-search'), undefined);
  });

  it('reserved and same-context conflicts are rejected by ST-22, naming the clash', () => {
    const reserved = validateKeymapOverrides({ 'quick-open.open': 'Escape' }, bindings);
    assert.deepEqual(reserved.overrides, {});
    assert.equal(reserved.dropped[0]?.reason, 'reserved-chord');

    const conflict = validateKeymapOverrides({ 'command-palette.open': 'ctrl+p' }, bindings);
    assert.deepEqual(conflict.overrides, {});
    assert.equal(conflict.dropped[0]?.reason, 'conflict');
    assert.equal(conflict.dropped[0]?.conflictingActionId, 'quick-open.open');

    // Same chord, different context: allowed.
    const otherContext = validateKeymapOverrides({ 'model.cycle': 'ctrl+/' }, bindings);
    assert.deepEqual(otherContext.overrides, { 'model.cycle': 'ctrl+/' });
  });

  it('effective chords resolve override-else-default, ignoring invalid overrides', () => {
    const row = bindingTable.find((item) => item.id === 'quick-open.open')!;
    assert.equal(resolveEffectiveChord(row, {}, 'ctrl'), 'ctrl+p');
    assert.equal(resolveEffectiveChord(row, { 'quick-open.open': 'CTRL+SHIFT+O' }, 'ctrl'), 'ctrl+shift+o');
    assert.equal(resolveEffectiveChord(row, { 'quick-open.open': 'Escape' }, 'ctrl'), 'ctrl+p');
    assert.equal(resolveEffectiveChord(row, { 'quick-open.open': 'bogus chord here' }, 'ctrl'), 'ctrl+p');
    assert.equal(resolveEffectiveChord(row, {}, 'meta'), 'meta+p');
  });
});
