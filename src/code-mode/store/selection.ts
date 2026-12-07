// Pure selection reducer + root store composition (ST-11..ST-13, ST-17).
// No React, no storage: provider.tsx wires this reducer into context,
// provider.tsx owns the profile-change re-read/reset dispatch (ST-13),
// and consumers read through the select* selectors below / useStore
// hooks, never raw dispatch shapes. The root reducer composes the
// readiness latch and banner slices from readiness.ts so the whole
// store stays node-testable without React.

import {
  DEFAULT_LAYOUT,
  assertLiveProfile,
  isReservedChord,
  normalizeChord,
  normalizeLayout,
  normalizeLayoutPatch,
  validateKeymapOverrides,
  type KeymapOverrides,
  type LayoutPreference,
} from './preferences.ts';
import {
  bannerReducer,
  initialReadinessState,
  readinessReducer,
  type Banner,
  type BannerAction,
  type ReadinessAction,
  type ReadinessState,
} from './readiness.ts';

export type CodeView = 'conversation' | 'inspector' | 'tasks';

export interface SelectionState {
  activeTaskId: string | null;
  activeProjectId: string | null;
  panel: string | null;
  view: CodeView;
}

export const initialSelectionState: SelectionState = {
  activeTaskId: null,
  activeProjectId: null,
  panel: null,
  view: 'conversation',
};

export type SelectionAction =
  | { type: 'selection/setActiveTask'; taskId: string | null }
  | { type: 'selection/setActiveProject'; projectId: string | null }
  | { type: 'selection/setPanel'; panel: string | null }
  | { type: 'selection/setView'; view: CodeView }
  | { type: 'selection/showView'; view: CodeView }
  | { type: 'selection/taskRemoved'; taskId: string }
  | { type: 'selection/projectRemoved'; projectId: string }
  | { type: 'selection/reset'; selection: SelectionState };

/**
 * Selection-slice transitions (ST-11/ST-12 half): removing the active
 * task/project nulls the matching active id (removing a non-active row
 * is a no-op); plain setView never touches layout flags — showView's
 * un-hide half is composed in the root reducer below. Pane identity
 * (panel) survives every view/layout transition.
 */
export function selectionReducer(
  state: SelectionState,
  action: SelectionAction,
): SelectionState {
  switch (action.type) {
    case 'selection/setActiveTask':
      return state.activeTaskId === action.taskId
        ? state
        : { ...state, activeTaskId: action.taskId };
    case 'selection/setActiveProject':
      return state.activeProjectId === action.projectId
        ? state
        : { ...state, activeProjectId: action.projectId };
    case 'selection/setPanel':
      return state.panel === action.panel ? state : { ...state, panel: action.panel };
    case 'selection/setView':
    case 'selection/showView':
      return state.view === action.view ? state : { ...state, view: action.view };
    case 'selection/taskRemoved':
      return state.activeTaskId === action.taskId
        ? { ...state, activeTaskId: null }
        : state;
    case 'selection/projectRemoved':
      return state.activeProjectId === action.projectId
        ? { ...state, activeProjectId: null }
        : state;
    case 'selection/reset':
      return action.selection;
  }
}

export type LayoutAction = { type: 'layout/patch'; patch: Partial<LayoutPreference> };

export type KeymapAction =
  | { type: 'keymap/setOverride'; actionId: string; chord: string }
  | { type: 'keymap/removeOverride'; actionId: string }
  | { type: 'keymap/resetAll' };

/**
 * Profile-change reset (ST-13): dispatched only by provider.tsx after
 * re-reading the new profile's preferences. Carries the new profile's
 * layout/keymap/selection wholesale; readiness resets and store-held
 * banners clear, so profile A's state can never render under B.
 */
export interface ProfileResetAction {
  type: 'store/profileReset';
  profile: string;
  layout: LayoutPreference;
  keymapOverrides: KeymapOverrides;
  selection: SelectionState;
}

export type CodeStoreAction =
  | SelectionAction
  | LayoutAction
  | KeymapAction
  | ProfileResetAction
  | ReadinessAction
  | BannerAction;

/** Consumer-facing dispatch surface: readiness actions are excluded —
 *  only the session bootstrap dispatch (ST-20) may fire them. */
export type PublicCodeStoreAction = Exclude<CodeStoreAction, ReadinessAction>;

export interface CodeStoreState {
  profile: string;
  layout: LayoutPreference;
  keymapOverrides: KeymapOverrides;
  selection: SelectionState;
  readiness: ReadinessState;
  banners: readonly Banner[];
}

export interface InitialCodeStoreState {
  profile: string;
  layout?: LayoutPreference;
  keymapOverrides?: KeymapOverrides;
  selection?: Partial<SelectionState>;
  banners?: readonly Banner[];
}

export function createInitialCodeStoreState(init: InitialCodeStoreState): CodeStoreState {
  return {
    profile: assertLiveProfile(init.profile),
    layout: init.layout === undefined ? { ...DEFAULT_LAYOUT } : normalizeLayout(init.layout),
    keymapOverrides: validateKeymapOverrides(init.keymapOverrides ?? {}).overrides,
    selection: { ...initialSelectionState, ...init.selection },
    readiness: initialReadinessState,
    banners: init.banners ?? [],
  };
}

function keymapReducer(
  state: CodeStoreState,
  action: Extract<CodeStoreAction, { type: `keymap/${string}` }>,
): CodeStoreState {
  switch (action.type) {
    case 'keymap/setOverride': {
      const chord = normalizeChord(action.chord);
      if (action.actionId.trim() === '' || chord === null || isReservedChord(chord)) {
        return state;
      }
      if (state.keymapOverrides[action.actionId] === chord) return state;
      const conflicts = Object.entries(state.keymapOverrides).some(
        ([id, bound]) => id !== action.actionId && bound === chord,
      );
      if (conflicts) return state;
      return {
        ...state,
        keymapOverrides: { ...state.keymapOverrides, [action.actionId]: chord },
      };
    }
    case 'keymap/removeOverride': {
      if (!(action.actionId in state.keymapOverrides)) return state;
      const next = { ...state.keymapOverrides };
      delete next[action.actionId];
      return { ...state, keymapOverrides: next };
    }
    case 'keymap/resetAll':
      return Object.keys(state.keymapOverrides).length === 0
        ? state
        : { ...state, keymapOverrides: {} };
  }
}

export function codeStoreReducer(
  state: CodeStoreState,
  action: CodeStoreAction,
): CodeStoreState {
  switch (action.type) {
    case 'readiness/ready':
    case 'readiness/failed':
    case 'readiness/reset': {
      const readiness = readinessReducer(state.readiness, action);
      return readiness === state.readiness ? state : { ...state, readiness };
    }
    case 'banners/push':
    case 'banners/dismiss':
    case 'banners/clearScope': {
      const banners = bannerReducer(state.banners, action);
      return banners === state.banners ? state : { ...state, banners };
    }
    case 'selection/showView': {
      // ST-12: showing a pane also un-hides its stored visibility flag.
      const selection = selectionReducer(state.selection, action);
      const layout =
        action.view === 'inspector' && !state.layout.inspector
          ? { ...state.layout, inspector: true }
          : action.view === 'tasks' && !state.layout.tasks
            ? { ...state.layout, tasks: true }
            : state.layout;
      return selection === state.selection && layout === state.layout
        ? state
        : { ...state, selection, layout };
    }
    case 'layout/patch': {
      const layout = normalizeLayoutPatch(state.layout, action.patch);
      return layout === state.layout ? state : { ...state, layout };
    }
    case 'keymap/setOverride':
    case 'keymap/removeOverride':
    case 'keymap/resetAll':
      return keymapReducer(state, action);
    case 'store/profileReset':
      return {
        profile: assertLiveProfile(action.profile),
        layout: normalizeLayout(action.layout),
        keymapOverrides: validateKeymapOverrides(action.keymapOverrides).overrides,
        selection: { ...initialSelectionState, ...action.selection },
        readiness: initialReadinessState,
        banners: [],
      };
    default: {
      const selection = selectionReducer(state.selection, action);
      return selection === state.selection ? state : { ...state, selection };
    }
  }
}

// --- Pure selectors (ST-17 seam; hooks in useStore.ts wrap these) ----------

export function selectProfile(state: CodeStoreState): string {
  return state.profile;
}

export function selectLayout(state: CodeStoreState): LayoutPreference {
  return state.layout;
}

export function selectKeymapOverrides(state: CodeStoreState): KeymapOverrides {
  return state.keymapOverrides;
}

export function selectSelection(state: CodeStoreState): SelectionState {
  return state.selection;
}

export function selectView(state: CodeStoreState): CodeView {
  return state.selection.view;
}

export function selectPanel(state: CodeStoreState): string | null {
  return state.selection.panel;
}

export function selectActiveTaskId(state: CodeStoreState): string | null {
  return state.selection.activeTaskId;
}

export function selectActiveProjectId(state: CodeStoreState): string | null {
  return state.selection.activeProjectId;
}

export function selectReadiness(state: CodeStoreState): ReadinessState {
  return state.readiness;
}

export function selectBanners(state: CodeStoreState): readonly Banner[] {
  return state.banners;
}
