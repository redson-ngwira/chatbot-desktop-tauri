// Root-reducer fixtures (ST-11, ST-12, ST-13; A-02, A-05, A-06):
// removal clears selection, showView vs plain setView, layout patch,
// keymap actions, and profile-reset re-derivation where profile A's
// selection/layout never render under profile B. Ambient node:test
// types come from bridge/node-test.d.ts.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  codeStoreReducer,
  createInitialCodeStoreState,
  initialSelectionState,
  type CodeStoreState,
} from './selection.ts';

function freshState(): CodeStoreState {
  return createInitialCodeStoreState({
    profile: 'acct-a',
    layout: { width: 500, inspector: false, tasks: false },
    selection: { activeTaskId: 'task-1', activeProjectId: 'proj-1', panel: 'review' },
  });
}

describe('initial state', () => {
  it('starts pending with frozen defaults and no selection', () => {
    const state = createInitialCodeStoreState({ profile: 'acct-a' });
    assert.deepEqual(state.layout, { width: 460, inspector: true, tasks: true });
    assert.deepEqual(state.selection, { ...initialSelectionState });
    assert.deepEqual(state.readiness, { status: 'pending', error: null });
    assert.deepEqual(state.banners, []);
    assert.deepEqual(state.keymapOverrides, {});
  });

  it('rejects the desktop-local profile at construction (ST-21)', () => {
    let message = '';
    try {
      createInitialCodeStoreState({ profile: 'redchats:desktop-local:v1' });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    assert.ok(message.includes('rejected'));
  });
});

describe('removal clears selection (ST-11, A-05)', () => {
  it('removing the active task/project nulls the matching id only', () => {
    const state = freshState();
    const afterTask = codeStoreReducer(state, { type: 'selection/taskRemoved', taskId: 'task-1' });
    assert.equal(afterTask.selection.activeTaskId, null);
    assert.equal(afterTask.selection.activeProjectId, 'proj-1');
    const afterProject = codeStoreReducer(state, {
      type: 'selection/projectRemoved',
      projectId: 'proj-1',
    });
    assert.equal(afterProject.selection.activeProjectId, null);
    assert.equal(afterProject.selection.activeTaskId, 'task-1');
  });

  it('removing a non-active row leaves selection untouched', () => {
    const state = freshState();
    const next = codeStoreReducer(state, { type: 'selection/taskRemoved', taskId: 'task-9' });
    assert.equal(next, state);
  });
});

describe('showView vs setView (ST-12, A-06)', () => {
  it('showView("inspector") sets the view and un-hides the inspector flag', () => {
    const state = freshState();
    const next = codeStoreReducer(state, { type: 'selection/showView', view: 'inspector' });
    assert.equal(next.selection.view, 'inspector');
    assert.equal(next.layout.inspector, true);
    assert.equal(next.layout.tasks, false);
    assert.equal(next.selection.panel, 'review');
  });

  it('showView("tasks") un-hides tasks; plain setView touches no flags', () => {
    const state = freshState();
    const shown = codeStoreReducer(state, { type: 'selection/showView', view: 'tasks' });
    assert.equal(shown.selection.view, 'tasks');
    assert.equal(shown.layout.tasks, true);
    const plain = codeStoreReducer(state, { type: 'selection/setView', view: 'inspector' });
    assert.equal(plain.selection.view, 'inspector');
    assert.equal(plain.layout.inspector, false);
    assert.equal(plain.layout, state.layout);
  });
});

describe('layout patch + keymap actions', () => {
  it('patchLayout clamps width and toggles stored flags only', () => {
    const state = freshState();
    const next = codeStoreReducer(state, { type: 'layout/patch', patch: { width: 9999 } });
    assert.equal(next.layout.width, 760);
    assert.equal(next.layout.inspector, false);
    assert.equal(codeStoreReducer(state, { type: 'layout/patch', patch: {} }), state);
  });

  it('setOverride accepts a valid chord, rejects reserved/conflicting/unknown shapes', () => {
    const state = freshState();
    const ok = codeStoreReducer(state, {
      type: 'keymap/setOverride',
      actionId: 'palette.open',
      chord: 'Ctrl+Shift+K',
    });
    assert.deepEqual(ok.keymapOverrides, { 'palette.open': 'ctrl+shift+k' });
    for (const chord of ['Escape', 'ctrl+c', 'Ctrl+D', 'ctrl+']) {
      const rejected = codeStoreReducer(ok, {
        type: 'keymap/setOverride',
        actionId: 'other.action',
        chord,
      });
      assert.equal(rejected, ok, chord);
    }
    const conflict = codeStoreReducer(ok, {
      type: 'keymap/setOverride',
      actionId: 'other.action',
      chord: 'ctrl+shift+k',
    });
    assert.equal(conflict, ok);
  });

  it('removeOverride and resetAll clear entries', () => {
    const state = codeStoreReducer(freshState(), {
      type: 'keymap/setOverride',
      actionId: 'a',
      chord: 'ctrl+k',
    });
    const removed = codeStoreReducer(state, { type: 'keymap/removeOverride', actionId: 'a' });
    assert.deepEqual(removed.keymapOverrides, {});
    assert.equal(codeStoreReducer(removed, { type: 'keymap/resetAll' }), removed);
  });
});

describe('profile reset isolation (ST-13, A-02)', () => {
  it('profile B state never carries A layout/selection/keymap/banners/readiness', () => {
    let state = freshState();
    state = codeStoreReducer(state, {
      type: 'keymap/setOverride',
      actionId: 'palette.open',
      chord: 'ctrl+shift+k',
    });
    state = codeStoreReducer(state, { type: 'readiness/ready' });
    state = codeStoreReducer(state, {
      type: 'banners/push',
      banner: { id: 'b1', scope: 'global', message: 'hi', dismissible: true },
    });
    const reset = codeStoreReducer(state, {
      type: 'store/profileReset',
      profile: 'acct-b',
      layout: { width: 700, inspector: true, tasks: true },
      keymapOverrides: {},
      selection: { ...initialSelectionState },
    });
    assert.equal(reset.profile, 'acct-b');
    assert.deepEqual(reset.layout, { width: 700, inspector: true, tasks: true });
    assert.deepEqual(reset.selection, { ...initialSelectionState });
    assert.deepEqual(reset.keymapOverrides, {});
    assert.deepEqual(reset.banners, []);
    assert.deepEqual(reset.readiness, { status: 'pending', error: null });
  });
});
