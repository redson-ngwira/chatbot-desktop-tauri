// Pure open-tab model (F-03 preview semantics, F-08 guards). No
// React/DOM: transitions over {tabs, activePath} only. Preview tab:
// single-click opens as preview and the next preview replaces it;
// double-click or any edit promotes to permanent; a dirty tab is
// never auto-replaced and never closed without an explicit force.

export interface OpenTab {
  path: string;
  /** Preview tabs cycle (F-03); permanent tabs stay until closed. */
  preview: boolean;
  dirty: boolean;
}

export interface TabsState {
  tabs: OpenTab[];
  activePath: string | null;
}

export interface OpenTabOptions {
  /** Open as the cycling preview tab (default true for clicks). */
  preview?: boolean;
}

export function tabLabel(path: string): string {
  const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return slash >= 0 ? path.slice(slash + 1) : path;
}

/** Open/activate `path`. Returns a new state; the input is untouched. */
export function openTab(
  state: TabsState,
  path: string,
  opts: OpenTabOptions = {},
): TabsState {
  const wantPreview = opts.preview ?? true;
  const existingAt = state.tabs.findIndex((t) => t.path === path);
  if (existingAt >= 0) {
    const tabs = state.tabs.map((tab, i) => {
      if (i !== existingAt) return tab;
      // Re-opening a preview as permanent (double-click) or any
      // dirty tab promotes it; a clean preview re-click stays preview.
      const promote = !wantPreview || tab.dirty;
      return promote ? { ...tab, preview: false } : tab;
    });
    return { tabs, activePath: path };
  }
  if (wantPreview) {
    const previewAt = state.tabs.findIndex((t) => t.preview);
    if (previewAt >= 0) {
      const current = state.tabs[previewAt] as OpenTab;
      if (!current.dirty) {
        const tabs = state.tabs.map((tab, i) =>
          i === previewAt ? { path, preview: true, dirty: false } : tab);
        return { tabs, activePath: path };
      }
      // Dirty preview is never auto-replaced: it becomes permanent
      // and the new preview opens beside it.
      const tabs = [
        ...state.tabs.map((tab, i) => (i === previewAt ? { ...tab, preview: false } : tab)),
        { path, preview: true, dirty: false },
      ];
      return { tabs, activePath: path };
    }
  }
  return { tabs: [...state.tabs, { path, preview: wantPreview, dirty: false }], activePath: path };
}

/** Promote a preview tab to permanent (double-click, F-03). */
export function promoteTab(state: TabsState, path: string): TabsState {
  return {
    tabs: state.tabs.map((t) => (t.path === path ? { ...t, preview: false } : t)),
    activePath: state.activePath,
  };
}

/**
 * Report dirty state from the editor/viewer. Editing promotes a
 * preview tab to permanent (F-03: edit a preview → it becomes
 * permanent and a dirty close prompts instead of discarding).
 */
export function markTabDirty(state: TabsState, path: string, dirty: boolean): TabsState {
  return {
    tabs: state.tabs.map((t) =>
      t.path === path ? { ...t, dirty, preview: dirty ? false : t.preview } : t),
    activePath: state.activePath,
  };
}

export type CloseDecision =
  | { allowed: true }
  | { allowed: false; reason: 'dirty' | 'missing' };

/** Dirty-close guard (F-06): close is refused until the user confirms. */
export function decideClose(state: TabsState, path: string): CloseDecision {
  const tab = state.tabs.find((t) => t.path === path);
  if (tab === undefined) return { allowed: false, reason: 'missing' };
  if (tab.dirty) return { allowed: false, reason: 'dirty' };
  return { allowed: true };
}

/** Remove a tab; activation falls to the next tab, else previous, else null. */
export function closeTab(state: TabsState, path: string): TabsState {
  const at = state.tabs.findIndex((t) => t.path === path);
  if (at < 0) return state;
  const tabs = state.tabs.filter((_, i) => i !== at);
  let activePath = state.activePath;
  if (state.activePath === path) {
    const successor = tabs[at] ?? tabs[at - 1];
    activePath = successor?.path ?? null;
  }
  return { tabs, activePath };
}

export function activateTab(state: TabsState, path: string): TabsState {
  if (!state.tabs.some((t) => t.path === path)) return state;
  return { tabs: state.tabs, activePath: path };
}
