// Selector hooks + the single store context (ST-07, ST-17). Consumers
// use these typed selectors/actions, never raw dispatch shapes. The
// context value deliberately carries no readiness setter for general
// consumers: readiness transitions are reachable only through
// useSessionBootstrapDispatch (the session bootstrap, ST-20 sole
// setter). Outside a provider every hook throws.

import { createContext, useContext, useMemo } from 'react';
import type { KeymapOverrides, LayoutPreference } from './preferences.ts';
import type { Banner, ReadinessAction, ReadinessState } from './readiness.ts';
import {
  selectActiveProjectId,
  selectActiveTaskId,
  selectBanners,
  selectKeymapOverrides,
  selectLayout,
  selectPanel,
  selectProfile,
  selectReadiness,
  selectSelection,
  selectView,
  type CodeStoreState,
  type CodeView,
  type PublicCodeStoreAction,
  type SelectionState,
} from './selection.ts';

export interface CodeStoreContextValue {
  state: CodeStoreState;
  /** Public dispatch: every action except the readiness latch actions. */
  dispatch: (action: PublicCodeStoreAction) => void;
  /** Session-bootstrap-only dispatch for the readiness latch (ST-20). */
  dispatchReadiness: (action: ReadinessAction) => void;
}

export const CodeStoreContext = createContext<CodeStoreContextValue | null>(null);

export function useCodeStoreContext(): CodeStoreContextValue {
  const value = useContext(CodeStoreContext);
  if (value === null) {
    throw new Error('Code store hooks must be used within CodeStoreProvider.');
  }
  return value;
}

export function useCodeStoreState(): CodeStoreState {
  return useCodeStoreContext().state;
}

export function useProfile(): string {
  return selectProfile(useCodeStoreContext().state);
}

export function useLayout(): LayoutPreference {
  return selectLayout(useCodeStoreContext().state);
}

export function useKeymapOverrides(): KeymapOverrides {
  return selectKeymapOverrides(useCodeStoreContext().state);
}

export function useSelection(): SelectionState {
  return selectSelection(useCodeStoreContext().state);
}

export function useView(): CodeView {
  return selectView(useCodeStoreContext().state);
}

export function usePanel(): string | null {
  return selectPanel(useCodeStoreContext().state);
}

export function useActiveTaskId(): string | null {
  return selectActiveTaskId(useCodeStoreContext().state);
}

export function useActiveProjectId(): string | null {
  return selectActiveProjectId(useCodeStoreContext().state);
}

export function useReadiness(): ReadinessState {
  return selectReadiness(useCodeStoreContext().state);
}

export function useBanners(): readonly Banner[] {
  return selectBanners(useCodeStoreContext().state);
}

export interface CodeStoreActions {
  setActiveTask(taskId: string | null): void;
  setActiveProject(projectId: string | null): void;
  setPanel(panel: string | null): void;
  setView(view: CodeView): void;
  showView(view: CodeView): void;
  patchLayout(patch: Partial<LayoutPreference>): void;
  setKeymapOverride(actionId: string, chord: string): void;
  removeKeymapOverride(actionId: string): void;
  resetKeymapOverrides(): void;
  pushBanner(banner: Banner): void;
  dismissBanner(id: string): void;
  clearBanners(scope: string): void;
  taskRemoved(taskId: string): void;
  projectRemoved(projectId: string): void;
}

export function useCodeStoreActions(): CodeStoreActions {
  const { dispatch } = useCodeStoreContext();
  return useMemo<CodeStoreActions>(
    () => ({
      setActiveTask: (taskId) => dispatch({ type: 'selection/setActiveTask', taskId }),
      setActiveProject: (projectId) =>
        dispatch({ type: 'selection/setActiveProject', projectId }),
      setPanel: (panel) => dispatch({ type: 'selection/setPanel', panel }),
      setView: (view) => dispatch({ type: 'selection/setView', view }),
      showView: (view) => dispatch({ type: 'selection/showView', view }),
      patchLayout: (patch) => dispatch({ type: 'layout/patch', patch }),
      setKeymapOverride: (actionId, chord) =>
        dispatch({ type: 'keymap/setOverride', actionId, chord }),
      removeKeymapOverride: (actionId) =>
        dispatch({ type: 'keymap/removeOverride', actionId }),
      resetKeymapOverrides: () => dispatch({ type: 'keymap/resetAll' }),
      pushBanner: (banner) => dispatch({ type: 'banners/push', banner }),
      dismissBanner: (id) => dispatch({ type: 'banners/dismiss', id }),
      clearBanners: (scope) => dispatch({ type: 'banners/clearScope', scope }),
      taskRemoved: (taskId) => dispatch({ type: 'selection/taskRemoved', taskId }),
      projectRemoved: (projectId) =>
        dispatch({ type: 'selection/projectRemoved', projectId }),
    }),
    [dispatch],
  );
}

/**
 * The readiness latch's only setter surface (ST-20): the session
 * bootstrap dispatches exactly one of readiness/ready | readiness/failed
 * through this; no other consumer hook exposes a ready/failed path.
 */
export function useSessionBootstrapDispatch(): (action: ReadinessAction) => void {
  return useCodeStoreContext().dispatchReadiness;
}
