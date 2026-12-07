// User-terminal lifecycle model (V-01…V-05, V-15/V-16, V-19, V-21,
// V-23; PLAN F11-T1). Pure derivations only — rendering and host
// calls live in TerminalSurface.tsx. Session ids are Rust-minted
// opaque wire ids bound (owner, project, generation); this module
// never mints, parses, or trusts one beyond echoing it back to the
// host. Agent PTY is F20/V-06 and is never modelled here.

import type { TerminalInfo } from '../bridge/ports/terminal.ts';
import { boundText, redactSecrets, sanitizeDisplayText, stripOsc } from './EvidenceRefs.ts';

export const MAX_TERMINAL_TABS = 4;
export const CLOSE_GRACE_MS = 3000;
export const TERMINAL_COLS_MIN = 2;
export const TERMINAL_COLS_MAX = 500;
export const TERMINAL_ROWS_MIN = 2;
export const TERMINAL_ROWS_MAX = 300;

export type TerminalPhase =
  | 'reserved' | 'spawning' | 'ready' | 'busy' | 'closing' | 'exited' | 'removed';
export type HostPhase = TerminalInfo['phase'];

export interface TerminalScope { owner: string; project: string }

export interface TerminalTab {
  key: string;
  sessionId: string | null;
  phase: TerminalPhase;
  shellId?: string;
  shellPath?: string;
  cols: number;
  rows: number;
  forced: boolean;
  preserved: boolean;
  scope: TerminalScope;
}

export function canAddTab(tabs: readonly TerminalTab[]): boolean {
  return tabs.filter((t) => t.phase !== 'removed').length < MAX_TERMINAL_TABS;
}

/** Host phase (alive/draining/exited/closed) → client lifecycle. */
export function mapHostPhase(phase: HostPhase): TerminalPhase {
  switch (phase) {
    case 'alive': return 'ready';
    case 'draining': return 'closing';
    case 'exited': return 'exited';
    case 'closed': return 'removed';
  }
}

let keyCounter = 0;
export function reservedTab(scope: TerminalScope, cols: number, rows: number): TerminalTab {
  keyCounter += 1;
  return {
    key: `term-tab-${keyCounter}`, sessionId: null, phase: 'reserved',
    cols, rows, forced: false, preserved: false, scope,
  };
}

export function spawningTab(tab: TerminalTab): TerminalTab {
  return tab.phase === 'reserved' ? { ...tab, phase: 'spawning' } : tab;
}

export function readyTab(
  tab: TerminalTab,
  started: { sessionId: string; shellId: string; shellPath: string; cols: number; rows: number },
): TerminalTab {
  return {
    ...tab, sessionId: started.sessionId, shellId: started.shellId,
    shellPath: started.shellPath, cols: started.cols, rows: started.rows, phase: 'ready',
  };
}

export function tabFromHost(info: TerminalInfo, scope: TerminalScope): TerminalTab {
  keyCounter += 1;
  return {
    key: `term-tab-${keyCounter}`, sessionId: info.sessionId,
    phase: mapHostPhase(info.phase), shellId: info.shellId, shellPath: info.shellPath,
    cols: info.cols, rows: info.rows, forced: false, preserved: false, scope,
  };
}

/** ready ⇄ busy presentation (activity), never a host state change. */
export function noteActivity(tab: TerminalTab): TerminalTab {
  return tab.phase === 'ready' ? { ...tab, phase: 'busy' } : tab;
}

export function noteIdle(tab: TerminalTab): TerminalTab {
  return tab.phase === 'busy' ? { ...tab, phase: 'ready' } : tab;
}

/** V-02/V-21: input suspends from the moment close is requested. */
export function inputSuspended(tab: TerminalTab): boolean {
  return tab.phase !== 'ready' && tab.phase !== 'busy';
}

/**
 * Close request (V-21): repeat close while closing/exited/removed is
 * an idempotent no-op (same object), so a double-click cannot force
 * a second exit state or a second host call.
 */
export function requestClose(tab: TerminalTab): TerminalTab {
  if (tab.phase === 'closing' || tab.phase === 'exited' || tab.phase === 'removed') return tab;
  return { ...tab, phase: 'closing' };
}

/** Host outcome after close: draining keeps closing; forced is named. */
export function applyCloseOutcome(tab: TerminalTab, outcome: string): TerminalTab {
  if (outcome === 'removed') return { ...tab, phase: 'removed' };
  if (outcome === 'forced') return { ...tab, phase: 'closing', forced: true };
  return { ...tab, phase: tab.phase === 'closing' ? 'closing' : tab.phase };
}

/** The single Exit event ends the closing state (V-02/V-21). */
export function applyExit(tab: TerminalTab): TerminalTab {
  return { ...tab, phase: 'removed' };
}

export function removeTab(tabs: readonly TerminalTab[], key: string): TerminalTab[] {
  return tabs.filter((t) => t.key !== key);
}

export function replaceTab(tabs: readonly TerminalTab[], next: TerminalTab): TerminalTab[] {
  return tabs.map((t) => (t.key === next.key ? next : t));
}

export function phaseLabel(tab: TerminalTab): string {
  switch (tab.phase) {
    case 'reserved': return 'starting…';
    case 'spawning': return 'starting…';
    case 'ready': return 'running';
    case 'busy': return 'running';
    case 'closing': return tab.forced ? 'closing — forced (after grace)' : 'closing…';
    case 'exited': return 'exited';
    case 'removed': return 'closed';
  }
}

/** V-04: shell-profile legibility — the path only, never env/argv. */
export function shellProfileLabel(tab: TerminalTab): string | null {
  return tab.shellPath !== undefined && tab.shellPath !== '' ? tab.shellPath : null;
}

export type ScopeDecision = 'preserve' | 'close-all' | 'cancel';

/**
 * Scope-change rule (V-03): a confirm is required before any live
 * shell is closed by a project/profile switch. Detach (preserve) ≠
 * close (kill) ≠ cancel are three distinct decisions.
 */
export function liveTabs(tabs: readonly TerminalTab[]): TerminalTab[] {
  return tabs.filter((t) => t.sessionId !== null && t.phase !== 'removed' && t.phase !== 'exited');
}

export function scopeNeedsConfirm(tabs: readonly TerminalTab[], next: TerminalScope): boolean {
  if (liveTabs(tabs).length === 0) return false;
  return liveTabs(tabs).some((t) => t.scope.owner !== next.owner || t.scope.project !== next.project);
}

/**
 * Apply the user's scope decision to the tab list. Preserve marks
 * tabs preserved (they stay bound to the old scope, labelled);
 * close-all moves them to closing (the surface performs host closes
 * before the parent switches); cancel changes nothing here.
 */
export function applyScopeDecision(
  tabs: readonly TerminalTab[], decision: ScopeDecision,
): TerminalTab[] {
  if (decision === 'preserve') return tabs.map((t) => ({ ...t, preserved: true }));
  if (decision === 'close-all') {
    return tabs.map((t) => (liveTabs([t]).length > 0 ? requestClose(t) : t));
  }
  return [...tabs];
}

/** V-16: zero-size hidden panes are guarded; sizes clamp host-side too. */
export function resizeGuard(cols: number, rows: number): { ok: boolean; cols: number; rows: number } {
  if (!Number.isFinite(cols) || !Number.isFinite(rows) || cols < TERMINAL_COLS_MIN || rows < TERMINAL_ROWS_MIN) {
    const safe = (v: number, max: number) =>
      Number.isFinite(v) ? Math.min(max, Math.max(1, Math.floor(v))) : 1;
    return { ok: false, cols: safe(cols, TERMINAL_COLS_MAX), rows: safe(rows, TERMINAL_ROWS_MAX) };
  }
  return {
    ok: true,
    cols: Math.min(TERMINAL_COLS_MAX, Math.floor(cols)),
    rows: Math.min(TERMINAL_ROWS_MAX, Math.floor(rows)),
  };
}

/** Single resize/write error semantics (V-16): surface once per change. */
export function shouldSurfaceError(lastSurfaced: string | null, next: string): boolean {
  return lastSurfaced !== next;
}

/**
 * Terminal output entering xterm (V-19): OSC payloads dropped before
 * they can reach clipboard or trace text (OSC 52 = injection);
 * OSC-8 label text is kept, CSI (colours/cursor) is preserved for xterm.
 */
export function sanitizeTerminalOutput(chunk: string): string {
  return stripOsc(chunk);
}

/**
 * Terminal selection → composer (V-23): user-chosen text, still
 * model-bound, so display sanitisation + secret redaction apply and
 * the bound shouts its omission count.
 */
export function selectionToComposer(selection: string): string | null {
  const clean = sanitizeDisplayText(selection);
  if (clean.trim() === '') return null;
  return boundText(clean, 4000, 1000).text;
}

export interface TerminalMentionContext {
  kind: 'terminal';
  sessionId: string;
  shellLabel: string | null;
}

/** `@`-mention provider seam (V-23; C-16 picker owns invocation). */
export const TERMINAL_MENTION_PROVIDER = {
  kind: 'terminal' as const,
  label: 'Terminal',
  hint: 'Reference the user terminal session',
};

export function terminalMentionContext(tab: TerminalTab): TerminalMentionContext | null {
  if (tab.sessionId === null) return null;
  return { kind: 'terminal', sessionId: tab.sessionId, shellLabel: shellProfileLabel(tab) };
}

/** Retained-transcript replay bound (V-15): Rust buffer tail only. */
export function transcriptReplayText(raw: string): string {
  return redactSecrets(stripOsc(raw));
}
