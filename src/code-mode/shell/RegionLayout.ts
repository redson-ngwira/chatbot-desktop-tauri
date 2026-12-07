// Pure concession solver + shell keyboard math (S-01..S-05, S-14, S-20;
// K6 separator/roving contracts for RegionDivider/SurfaceHost). No React,
// DOM or storage — node-testable. Stored layout stays the F3a frozen
// shape {width, inspector, tasks} (320-760, default 460); everything
// derived here (shrunk widths, derived-closed, percents) is EPHEMERAL,
// never written to the store (G-43/X-07), so widening auto-restores (B2).

import {
  clampLayoutWidth,
  LAYOUT_WIDTH_MAX,
  LAYOUT_WIDTH_MIN,
} from '../store/preferences.ts';

export { LAYOUT_WIDTH_MAX, LAYOUT_WIDTH_MIN };

/** Inspector never renders narrower than this (S-01 floor; = stored min). */
export const INSPECTOR_FLOOR_WIDTH = LAYOUT_WIDTH_MIN;
/** Narrow icon rail below the expand boundary (S-14; M15 columns.ts:33). */
export const ICON_RAIL_WIDTH = 56;
/** Expanded task-rail width when no divider preference is stored for it. */
export const EXPANDED_RAIL_WIDTH = 248;
/** At/above this viewport the rail expands; below it, icon rail (M15). */
export const RAIL_EXPAND_MIN_VIEWPORT = 1024;
/** Conversation centre minimum before the inspector concedes (S-01). */
export const CONVERSATION_MIN_WIDTH = 320;
/** Rendered resize-divider thickness, reserved inside the width budget. */
export const DIVIDER_WIDTH = 8;
/** Divider keyboard steps: plain arrows, Shift = coarse step (S-03). */
export const DIVIDER_STEP_PX = 16;
export const DIVIDER_LARGE_STEP_PX = 64;

const finiteOr = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const positiveOr = (value: number | undefined, fallback: number): number =>
  finiteOr(value, fallback) > 0 ? finiteOr(value, fallback) : fallback;

// --- S-02 ephemeral percent record (never persisted) ------------------------
// Back-compatible read: legacy records may carry `percent`/`widthPercent`
// plus the viewport the px width was saved for. The store's frozen shape
// keeps unknown fields verbatim; shell reads them ephemerally and never
// writes them back (percent is derived state, G-43).

export interface EphemeralLayoutRecord {
  percent: number | null;
  viewportWidth: number | null;
}

export function parseEphemeralLayoutRecord(raw: unknown): EphemeralLayoutRecord {
  if (typeof raw !== 'object' || raw === null) return { percent: null, viewportWidth: null };
  const record = raw as Record<string, unknown>;
  const percentRaw = record.percent ?? record.widthPercent;
  const viewportRaw = record.viewportWidth ?? record.pxViewportWidth ?? record.savedViewportWidth;
  const percent = finiteOr(percentRaw, Number.NaN);
  const viewport = finiteOr(viewportRaw, Number.NaN);
  return {
    percent: Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : null,
    viewportWidth: Number.isFinite(viewport) && viewport > 0 ? Math.round(viewport) : null,
  };
}

/** Ephemeral percent for a rendered width (2dp); null without a viewport. */
export function percentForWidth(widthPx: number, viewportWidth: number): number | null {
  if (!(viewportWidth > 0) || !Number.isFinite(widthPx)) return null;
  return Math.round((widthPx / viewportWidth) * 10000) / 100;
}

/** Px width a percent referred to at `viewportWidth` (rounded, unclamped). */
export function widthForPercent(percent: number, viewportWidth: number): number {
  if (!(viewportWidth > 0) || !Number.isFinite(percent)) return 0;
  return Math.round((viewportWidth * percent) / 100);
}

/**
 * Preferred inspector width for the solver (S-02): the exact stored px is
 * restored only at the viewport width it was saved for; at any other
 * viewport the ephemeral percent re-derives the preference (then the
 * solver concedes ephemerally). With no record the stored px is simply
 * the preference — the store shape is never rewritten either way.
 */
export function resolvePreferredWidth(
  storedWidth: number,
  record: EphemeralLayoutRecord,
  viewportWidth: number,
): number {
  const stored = clampLayoutWidth(finiteOr(storedWidth, LAYOUT_WIDTH_MIN));
  if (!(viewportWidth > 0)) return stored;
  if (record.viewportWidth === Math.round(viewportWidth)) return stored;
  if (record.percent !== null) return clampLayoutWidth(widthForPercent(record.percent, viewportWidth));
  return stored;
}

// --- S-01/S-14 concession solver --------------------------------------------

export type RailMode = 'expanded' | 'icon' | 'hidden';
export type RailModePreference = 'auto' | 'expanded' | 'icon';
export type InspectorCloseReason = 'open' | 'stored-closed' | 'concession' | 'task-switch';
export type ConcessionStage =
  | 'unmeasured'
  | 'preferred'
  | 'shrunk'
  | 'derived-closed'
  | 'stored-closed'
  | 'task-switch-closed';

export interface ConcessionInput {
  /** Viewport (code-surface) width in px; <= 0 means not yet measured. */
  viewportWidth: number;
  /** Stored inspector width preference (store clamps 320-760). */
  storedWidth: number;
  /** Stored inspector preference (open/closed) — never mutated here. */
  inspectorOpen: boolean;
  /** Stored tasks-rail preference; false hides the rail (still mounted). */
  tasksOpen?: boolean;
  /** Ephemeral manual rail override (S-14 re-expand below the boundary). */
  railModePreference?: RailModePreference;
  /** Ephemeral task-switch derivation (S-21): force-closed for this task. */
  inspectorForceClosed?: boolean;
  expandedRailWidth?: number;
  conversationMinWidth?: number;
  inspectorFloorWidth?: number;
}

export interface DerivedLayout {
  viewportWidth: number;
  measured: boolean;
  /** Clamped stored preference — reported, never written back. */
  preferredWidth: number;
  railMode: RailMode;
  railWidth: number;
  inspectorOpen: boolean;
  /** True when closed by concession/task-switch, not by stored preference. */
  derivedClosed: boolean;
  closeReason: InspectorCloseReason;
  stage: ConcessionStage;
  inspectorWidth: number;
  /** Ephemeral percent of viewport (S-02); null when closed/unmeasured. */
  inspectorPercent: number | null;
  conversationWidth: number;
  /** S-05: derived-closed is the entry to one-view-at-a-time. */
  oneViewEligible: boolean;
}

export function resolveRailMode(
  tasksOpen: boolean,
  viewportWidth: number,
  preference: RailModePreference = 'auto',
): RailMode {
  if (!tasksOpen) return 'hidden';
  if (preference === 'expanded') return 'expanded';
  if (preference === 'icon') return 'icon';
  if (!(viewportWidth > 0)) return 'expanded'; // unmeasured: no icon flash
  return viewportWidth >= RAIL_EXPAND_MIN_VIEWPORT ? 'expanded' : 'icon';
}

/**
 * Concession order (S-01): preferred fit -> shrink inspector to the 320
 * floor -> derive closed (preference untouched) -> centre absorbs last.
 * The inspector is never stretched beyond the stored preference, and
 * regions are never stacked full-height (S-05).
 */
export function solveConcession(input: ConcessionInput): DerivedLayout {
  const viewport = Math.max(0, Math.round(finiteOr(input.viewportWidth, 0)));
  const measured = viewport > 0;
  const preferredWidth = clampLayoutWidth(finiteOr(input.storedWidth, LAYOUT_WIDTH_MIN));
  const floor = Math.max(1, Math.round(positiveOr(input.inspectorFloorWidth, INSPECTOR_FLOOR_WIDTH)));
  const conversationMin = Math.max(
    0,
    Math.round(positiveOr(input.conversationMinWidth, CONVERSATION_MIN_WIDTH)),
  );
  const railMode = resolveRailMode(
    input.tasksOpen ?? true,
    viewport,
    input.railModePreference ?? 'auto',
  );
  const railWidth =
    railMode === 'hidden'
      ? 0
      : railMode === 'icon'
        ? ICON_RAIL_WIDTH
        : Math.max(ICON_RAIL_WIDTH, Math.round(positiveOr(input.expandedRailWidth, EXPANDED_RAIL_WIDTH)));
  const railDivider = railWidth > 0 ? DIVIDER_WIDTH : 0;

  const base = { viewportWidth: viewport, measured, preferredWidth, railMode, railWidth };
  const centreWidth = measured ? Math.max(0, viewport - railWidth - railDivider) : 0;
  const closed = (
    closeReason: InspectorCloseReason, stage: ConcessionStage, derivedClosed: boolean,
  ): DerivedLayout => ({
    ...base, inspectorOpen: false, derivedClosed, closeReason, stage,
    inspectorWidth: 0, inspectorPercent: null,
    conversationWidth: centreWidth, oneViewEligible: derivedClosed,
  });
  const open = (stage: ConcessionStage, width: number, conversationWidth: number): DerivedLayout => ({
    ...base, inspectorOpen: true, derivedClosed: false, closeReason: 'open', stage,
    inspectorWidth: width, inspectorPercent: percentForWidth(width, viewport),
    conversationWidth, oneViewEligible: false,
  });

  if (!input.inspectorOpen) {
    return closed('stored-closed', measured ? 'stored-closed' : 'unmeasured', false);
  }
  if (!measured) {
    // First frame: render the preference; the observer pass replaces it.
    return { ...open('unmeasured', preferredWidth, 0), inspectorPercent: null };
  }
  // S-21: task switch derives closed (no stale details); panes mounted.
  if (input.inspectorForceClosed) return closed('task-switch', 'task-switch-closed', true);

  const spaceForInspector = viewport - railWidth - railDivider - DIVIDER_WIDTH - conversationMin;
  if (spaceForInspector >= preferredWidth) {
    return open('preferred', preferredWidth, centreWidth - DIVIDER_WIDTH - preferredWidth);
  }
  if (spaceForInspector >= floor) return open('shrunk', spaceForInspector, conversationMin);
  // Below the floor: derive closed; centre absorbs last (may dip below
  // its own minimum at tiny widths).
  return closed('concession', 'derived-closed', true);
}

// --- S-23 slot contract: solver-width-gated Context section ------------------

/** The derived Context section mounts only in an openly rendered
 * inspector at/above the floor; gating is placement only (S-23). */
export function isContextSectionVisible(
  derived: Pick<DerivedLayout, 'inspectorOpen' | 'derivedClosed' | 'inspectorWidth'>,
): boolean {
  return derived.inspectorOpen && !derived.derivedClosed &&
    derived.inspectorWidth >= INSPECTOR_FLOOR_WIDTH;
}

// --- S-03/S-20 divider math (frozen drag-start, no compounded deltas) --------
// The inspector sits right of the divider: moving the divider right
// narrows the inspector, moving it left widens it. ArrowLeft widens,
// ArrowRight narrows; Shift takes the coarse step; Home/End jump to the
// stored width bounds. Unknown keys return null (not handled).

export function widthAfterDividerKey(
  currentWidth: number,
  key: string,
  shiftKey: boolean,
): number | null {
  const current = clampLayoutWidth(finiteOr(currentWidth, LAYOUT_WIDTH_MIN));
  const step = shiftKey ? DIVIDER_LARGE_STEP_PX : DIVIDER_STEP_PX;
  switch (key) {
    case 'ArrowLeft': return clampLayoutWidth(current + step);
    case 'ArrowRight': return clampLayoutWidth(current - step);
    case 'Home': return LAYOUT_WIDTH_MIN;
    case 'End': return LAYOUT_WIDTH_MAX;
    default: return null;
  }
}

/** Width at a drag point from the frozen drag-start geometry (S-03/S-20).
 * Pure in (startWidth, startX, currentX): repeated moves never compound. */
export function dragWidthAt(dragStartWidth: number, dragStartX: number, currentX: number): number {
  const start = finiteOr(dragStartWidth, LAYOUT_WIDTH_MIN);
  const delta = finiteOr(currentX, dragStartX) - finiteOr(dragStartX, 0);
  return clampLayoutWidth(start - delta);
}

// --- K6 roving-tabindex index math (consumed by SurfaceHost's strip) ---------

export function rovingTabIndex(currentIndex: number, key: string, count: number): number {
  if (!(count > 0)) return -1;
  const current = Math.min(count - 1, Math.max(0, Math.floor(finiteOr(currentIndex, 0))));
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown': return (current + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp': return (current - 1 + count) % count;
    case 'Home': return 0;
    case 'End': return count - 1;
    default: return current;
  }
}
