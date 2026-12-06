/**
 * Persisted pane layout for code-next. Keeps the frozen localStorage key
 * `redchats:code-layout:v1:<profile>` and the `{ width, inspector, tasks }`
 * JSON shape, so saved preferences survive unchanged. Moved verbatim from
 * `store.tsx`, which re-exports these helpers.
 */
import type { LayoutState } from './types';

export const LAYOUT_MIN_WIDTH = 320;
export const LAYOUT_MAX_WIDTH = 760;
export const LAYOUT_DEFAULT_WIDTH = 460;

/** Aliases matching the old inspector-width naming, for shell code. */
export const MIN_LAYOUT_WIDTH = LAYOUT_MIN_WIDTH;
export const MAX_LAYOUT_WIDTH = LAYOUT_MAX_WIDTH;
export const DEFAULT_LAYOUT_WIDTH = LAYOUT_DEFAULT_WIDTH;

const DEFAULT_LAYOUT: LayoutState = {
  width: LAYOUT_DEFAULT_WIDTH,
  inspector: true,
  tasks: true,
};

export function layoutStorageKey(profile: string): string {
  return `redchats:code-layout:v1:${profile}`;
}

/** Round and clamp a width into the supported inspector range. */
export function boundLayoutWidth(width: number): number {
  if (!Number.isFinite(width)) return LAYOUT_DEFAULT_WIDTH;
  return Math.max(
    LAYOUT_MIN_WIDTH,
    Math.min(LAYOUT_MAX_WIDTH, Math.round(width)),
  );
}

/**
 * Read one profile's persisted layout. Tolerant by design: any missing
 * or malformed field falls back to the default (visible panes, 460px),
 * matching the previous layout reader. Never throws.
 */
export function readLayoutState(profile: string): LayoutState {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(layoutStorageKey(profile)) ?? 'null',
    );
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_LAYOUT };
    const value = parsed as Partial<LayoutState>;
    return {
      width:
        typeof value.width === 'number'
          ? boundLayoutWidth(value.width)
          : LAYOUT_DEFAULT_WIDTH,
      inspector: value.inspector !== false,
      tasks: value.tasks !== false,
    };
  } catch {
    return { ...DEFAULT_LAYOUT };
  }
}
