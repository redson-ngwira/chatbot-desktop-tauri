// K2/K9 provider (keyboard-focus spec; PLAN F15-T1/F5-T5). Keyboard owns
// the stack, the Esc ladder and focus/caret restore; shell (F5) mounts
// this provider in its SurfaceHost slot and declares no precedence list
// (X-05). All precedence/ladder/successor decisions are the pure
// functions in keymap.ts — this file is only the DOM/React edge: stack
// state, opener capture, one capture-phase Escape listener (removed on
// unmount), and focus restoration. Standalone-mountable without shell.

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import {
  decideEscape, popSurface as removeEntry, pushSurface as pushEntry,
  receivesKeys as topReceivesKeys, successorFocusId, topSurface,
  type EscapeContext, type EscapeOutcome, type SurfaceEntry, type SurfaceKind,
} from './keymap.ts';

export interface SurfaceStackApi {
  stack: readonly SurfaceEntry[];
  topId: string | null;
  /** Push (or re-top) a surface, capturing the opener element + caret. */
  pushSurface(entry: { id: string; kind: SurfaceKind; openerId?: string; openerElement?: HTMLElement }): void;
  /** Remove a surface; focus+caret return to its opener (K2), or to the
   * K9 successor when the opener is gone/disabled — never to <body>. */
  closeSurface(id: string): void;
  /** Register/unregister a surface's container element (ref callback). */
  attachSurface(id: string, element: HTMLElement | null): void;
  /** Top-surface-only dispatch check (K2). */
  receivesKeys(id: string): boolean;
  /** Apply the Esc ladder to the current stack; returns the outcome. */
  handleEscape(): EscapeOutcome;
  /** K9: named successor for a removed element inside `container`,
   * resolved from a pre-removal snapshot (next sibling, else previous,
   * else the provider fallback). */
  successorFor(container: HTMLElement, removed: HTMLElement): HTMLElement | null;
}

const SurfaceStackContext = createContext<SurfaceStackApi | null>(null);

export function useSurfaceStack(): SurfaceStackApi {
  const api = useContext(SurfaceStackContext);
  if (api === null) throw new Error('SurfaceStack hooks must be used within SurfaceStackProvider.');
  return api;
}

interface OpenerCapture {
  element: HTMLElement;
  start: number | null;
  end: number | null;
  container: HTMLElement | null;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), ' +
  'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function isDisabled(element: HTMLElement): boolean {
  return 'disabled' in element && (element as HTMLButtonElement).disabled === true;
}

function focusableElements(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)]
    .filter((element) => element.isConnected && !isDisabled(element));
}

function captureOpener(element: HTMLElement): OpenerCapture {
  let start: number | null = null;
  let end: number | null = null;
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    try { start = element.selectionStart; end = element.selectionEnd; } catch { /* some input types */ }
  }
  const host = element.closest<HTMLElement>('[data-surface-root]') ?? element.parentElement;
  return { element, start, end, container: host };
}

function restoreOpener(capture: OpenerCapture): boolean {
  const { element } = capture;
  if (!element.isConnected || isDisabled(element)) return false;
  element.focus({ preventScroll: true });
  if (capture.start !== null && capture.end !== null &&
      (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    try { element.setSelectionRange(capture.start, capture.end); } catch { /* type may reject */ }
  }
  return true;
}

export interface SurfaceStackProviderProps {
  children: ReactNode;
  /** Element id of the composer stand-in/surface: last-resort K9 focus. */
  fallbackFocusId?: string;
  /** Live busy/empty/menu facts for the Esc ladder (host-owned state). */
  escapeContext?: () => EscapeContext;
  /** Host acts on ladder outcomes it owns (stop, clear draft, blur). */
  onEscapeOutcome?: (outcome: EscapeOutcome, surfaceId: string | null) => void;
}

export function SurfaceStackProvider(props: SurfaceStackProviderProps) {
  const { children, fallbackFocusId, escapeContext, onEscapeOutcome } = props;
  const [stack, setStack] = useState<readonly SurfaceEntry[]>([]);
  const openers = useRef(new Map<string, OpenerCapture>());
  const containers = useRef(new Map<string, HTMLElement>());
  const stackRef = useRef(stack);
  stackRef.current = stack;

  const fallbackElement = useCallback((): HTMLElement | null => {
    if (fallbackFocusId) {
      const byId = document.getElementById(fallbackFocusId);
      if (byId instanceof HTMLElement) return byId;
    }
    const composer = stackRef.current.find((entry) => entry.kind === 'composer');
    const container = composer ? containers.current.get(composer.id) : undefined;
    return container ? focusableElements(container)[0] ?? null : null;
  }, [fallbackFocusId]);

  const successorFor = useCallback((container: HTMLElement, removed: HTMLElement): HTMLElement | null => {
    const elements = focusableElements(container);
    const candidates = elements.map((element, index) => ({ id: `f${index}`, disabled: isDisabled(element) }));
    const removedAt = elements.indexOf(removed);
    const fallback = fallbackElement();
    const successorId = successorFocusId(removedAt >= 0 ? `f${removedAt}` : '', candidates, '');
    const successor = elements.find((_, index) => `f${index}` === successorId);
    return successor ?? fallback;
  }, [fallbackElement]);

  const closeSurface = useCallback((id: string) => {
    const capture = openers.current.get(id);
    // Snapshot the opener pane before any unmount so the K9 successor
    // (next sibling of a gone opener) is still resolvable afterwards.
    const snapshot = capture?.container && capture.container.isConnected
      ? focusableElements(capture.container) : [];
    const goneOpenerSuccessor = capture && (snapshot.length > 0)
      ? snapshot.indexOf(capture.element) >= 0
        ? snapshot.find((element, index) => index > snapshot.indexOf(capture.element)) ??
          snapshot.find((_, index) => index < snapshot.indexOf(capture.element)) ?? null
        : snapshot[0] ?? null
      : null;
    setStack((current) => removeEntry(current, id));
    openers.current.delete(id);
    if (capture && restoreOpener(capture)) return;
    const target = goneOpenerSuccessor ?? fallbackElement();
    target?.focus({ preventScroll: true });
  }, [fallbackElement]);

  const pushSurface: SurfaceStackApi['pushSurface'] = useCallback((entry) => {
    const active = document.activeElement;
    const opener = entry.openerElement ??
      (active instanceof HTMLElement && !containers.current.get(entry.id)?.contains(active) ? active : undefined);
    if (opener) openers.current.set(entry.id, captureOpener(opener));
    setStack((current) => pushEntry(current, {
      id: entry.id, kind: entry.kind,
      openerId: entry.openerId ?? (opener?.id || undefined),
    }));
  }, []);

  const attachSurface = useCallback((id: string, element: HTMLElement | null) => {
    if (element) containers.current.set(id, element);
    else containers.current.delete(id);
  }, []);

  const handleEscape = useCallback((): EscapeOutcome => {
    const context = escapeContext?.() ?? { menuOpen: false, busy: false, composerEmpty: true };
    const decision = decideEscape(stackRef.current, context);
    onEscapeOutcome?.(decision.outcome, decision.surfaceId);
    if ((decision.outcome === 'close-surface' || decision.outcome === 'skip-approval') && decision.surfaceId) {
      closeSurface(decision.surfaceId);
    }
    return decision.outcome;
  }, [closeSurface, escapeContext, onEscapeOutcome]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.repeat) return;
      if (handleEscape() !== 'none') event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleEscape]);

  const api = useMemo<SurfaceStackApi>(() => ({
    stack,
    topId: topSurface(stack)?.id ?? null,
    pushSurface,
    closeSurface,
    attachSurface,
    receivesKeys: (id) => topReceivesKeys(stack, id),
    handleEscape,
    successorFor,
  }), [attachSurface, closeSurface, handleEscape, pushSurface, stack, successorFor]);

  return <SurfaceStackContext.Provider value={api}>{children}</SurfaceStackContext.Provider>;
}
