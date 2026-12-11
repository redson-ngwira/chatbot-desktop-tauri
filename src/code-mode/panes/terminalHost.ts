// Real-host wiring for TerminalPane over the terminal bridge port
// (bridge/ports/terminal.ts: terminal_start/write/resize/close/list).
// Outside Tauri (browser dev) start is a no-op returning null and the
// pane keeps its simulated fixture shell, honestly.
//
// Host output mechanism: `terminal_poll_output` (registered
// host-side over TerminalRegistry::poll_output) drains queued PTY
// chunks; the hook passes the original PTY output to the emulator.
// terminal_list still supplies phase for the status line.
import { useCallback, useEffect, useRef, useState } from 'react';
import { resolveWorkspaceRoot } from '../app/workspaceRoot.ts';
import {
  terminalClose, terminalList, terminalPollOutput, terminalResize, terminalStart, terminalWrite,
} from '../bridge/ports/terminal.ts';
import type { TerminalInfo, TerminalPoll } from '../bridge/ports/terminal.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';

export const TERMINAL_PANE_OWNER = 'terminal-pane';
export const TERMINAL_DEFAULT_COLS = 80;
export const TERMINAL_DEFAULT_ROWS = 24;

export interface TerminalScope { owner: string; project: string }
export interface TerminalHostStatus { text: string; error?: boolean }
export interface TerminalSessionHandle {
  scope: TerminalScope;
  sessionId: string;
  write(data: string): Promise<void>;
  resize(cols: number, rows: number): Promise<void>;
  pollOnce(): Promise<TerminalInfo | null>;
  pollOutput(): Promise<TerminalPoll>;
  dispose(): Promise<void>;
}
export interface StartTerminalOptions {
  workspace?: string;
  cols?: number;
  rows?: number;
  invoke?: BridgeInvoke;
  isTauri?: boolean;
}

let cachedScope: TerminalScope | null = null;

/**
 * Pane-owned terminal scope: owner constant + selected workspace
 * root (store-cached). Keyed by the resolved root, so a workspace
 * change scopes the next started session to the new folder while
 * an unchanged root never re-invokes the host.
 */
export async function resolveTerminalScope(invoke?: BridgeInvoke): Promise<TerminalScope> {
  const project = await resolveWorkspaceRoot(invoke);
  if (cachedScope === null || cachedScope.project !== project) {
    cachedScope = { owner: TERMINAL_PANE_OWNER, project };
  }
  return cachedScope;
}

/** Test seam: forget the cached scope (workspace store is separate). */
export function resetTerminalScopeCache(): void {
  cachedScope = null;
}

export function isTauriAvailable(): boolean {
  return typeof window !== 'undefined'
    && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Host clamp bounds (delegates.rs:128-129): cols 2..=500, rows 2..=300. */
export function clampTerminalSize(cols: number, rows: number): { cols: number; rows: number } {
  const clamp = (v: number, lo: number, hi: number, fallback: number): number =>
    Math.min(hi, Math.max(lo, Number.isFinite(v) ? Math.round(v) : fallback));
  return {
    cols: clamp(cols, 2, 500, TERMINAL_DEFAULT_COLS),
    rows: clamp(rows, 2, 300, TERMINAL_DEFAULT_ROWS),
  };
}

// .rp-term-body metrics (panes.css): padding 4px 12px 8px, font
// 12.5px/1.55 ui-monospace (~7.5px/char). Approximate fit only.
export function terminalSizeForElement(width: number, height: number): { cols: number; rows: number } {
  if (!(width > 0) || !(height > 0)) {
    return { cols: TERMINAL_DEFAULT_COLS, rows: TERMINAL_DEFAULT_ROWS };
  }
  return clampTerminalSize(Math.floor((width - 24) / 7.5), Math.floor((height - 12) / 19.375));
}

const ANSI_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/g;

/** Append drained PTY text to accumulated lines (partial last line
 * stays buffered in `rest` until its newline arrives). ANSI escape
 * sequences are stripped (the pane renders plain lines; colour
 * fidelity is out of scope). Pure. */
export function appendOutputText(
  lines: string[], rest: string, text: string,
): { lines: string[]; rest: string } {
  const parts = (rest + text.replace(ANSI_RE, ''))
    // A CRLF is one newline, not a redraw: normalise it before the
    // per-line \r collapse below (otherwise the \r at the end of every
    // completed line would erase the line itself).
    .replace(/\r\n/g, '\n')
    .split('\n')
    // PTY redraws use a bare \r: only the segment after the last one
    // is what a real terminal would show for that line.
    .map((l) => l.slice(l.lastIndexOf('\r') + 1));
  const nextRest = parts.pop() ?? '';
  const done = parts.map((l) => l.replace(/\r$/, ''));
  return { lines: [...lines, ...done].slice(-300), rest: nextRest };
}

/** Honest status derived from one terminal_list poll. Output text
 * itself renders from poll_output accumulation, not from here. */
export function describeTerminalPoll(info: TerminalInfo | null): TerminalHostStatus | null {
  if (!info) return { text: 'Terminal session ended (not found in host list).', error: true };
  if (info.phase === 'alive') return null;
  if (info.phase === 'draining') return { text: 'Terminal is closing…' };
  if (info.phase === 'exited') return { text: 'Terminal shell exited.' };
  return { text: 'Terminal session closed.', error: true };
}

/** Start ONE host session; null outside Tauri (fixture fallback stays in the pane). */
export async function startTerminalSession(
  options: StartTerminalOptions = {},
): Promise<TerminalSessionHandle | null> {
  const isTauri = options.isTauri ?? isTauriAvailable();
  if (!isTauri) return null;
  const invoke = options.invoke;
  const scope = options.workspace ? { owner: TERMINAL_PANE_OWNER, project: options.workspace } : await resolveTerminalScope(invoke);
  const size = clampTerminalSize(
    options.cols ?? TERMINAL_DEFAULT_COLS, options.rows ?? TERMINAL_DEFAULT_ROWS);
  const started = await terminalStart(
    { owner: scope.owner, project: scope.project, cols: size.cols, rows: size.rows }, invoke);
  let disposed = false;
  let lastSize = { cols: started.cols, rows: started.rows };
  return {
    scope,
    sessionId: started.sessionId,
    async write(data: string): Promise<void> {
      if (disposed) throw new Error('Terminal session is closed');
      await terminalWrite(
        { owner: scope.owner, project: scope.project, sessionId: started.sessionId, data }, invoke);
    },
    async resize(cols: number, rows: number): Promise<void> {
      const next = clampTerminalSize(cols, rows);
      if (disposed || (next.cols === lastSize.cols && next.rows === lastSize.rows)) return;
      const prev = lastSize;
      lastSize = next;
      try {
        await terminalResize(
          { owner: scope.owner, project: scope.project, sessionId: started.sessionId, ...next }, invoke);
      } catch (e) { lastSize = prev; throw e; }
    },
    async pollOnce(): Promise<TerminalInfo | null> {
      const list = await terminalList({ owner: scope.owner, project: scope.project }, invoke);
      return list.find((i) => i.sessionId === started.sessionId) ?? null;
    },
    async pollOutput(): Promise<TerminalPoll> {
      return terminalPollOutput(
        { owner: scope.owner, project: scope.project, sessionId: started.sessionId, maxChunks: 32 },
        invoke);
    },
    async dispose(): Promise<void> {
      if (disposed) return;
      disposed = true;
      try {
        await terminalClose(
          { owner: scope.owner, project: scope.project, sessionId: started.sessionId }, invoke);
      } catch { /* already closed/exited host-side */ }
    },
  };
}

export interface TerminalHost {
  isHost: boolean;
  ready: boolean;
  status: TerminalHostStatus | null;
  project?: string;
  writeInput(data: string): Promise<boolean>;
  resizeTo(cols: number, rows: number): void;
}

/** Mount-starts one session (Tauri only), polls list status, closes on unmount. */
export function useTerminalHost(onOutput: (text: string) => void, workspace?: string): TerminalHost {
  const [isHost] = useState(isTauriAvailable);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<TerminalHostStatus | null>(null);
  const output = useRef(onOutput);
  output.current = onOutput;
  const [project, setProject] = useState<string>();
  const handleRef = useRef<TerminalSessionHandle | null>(null);

  useEffect(() => {
    if (!isHost) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastKey = '';
    const showStatus = (next: TerminalHostStatus | null): void => {
      const key = next ? `${next.error ? 'e' : 's'}:${next.text}` : '';
      if (key === lastKey) return;
      lastKey = key;
      setStatus(next);
    };
    const poll = async (): Promise<void> => {
      const handle = handleRef.current;
      if (!handle || disposed) return;
      try {
        const drained = await handle.pollOutput();
        if (disposed) return;
        if (drained.text) output.current(drained.text);
        const info = await handle.pollOnce();
        if (!disposed) {
          showStatus(describeTerminalPoll(info));
          if (!info || info.phase === 'exited' || info.phase === 'closed') setReady(false);
        }
      } catch (e: unknown) { if (!disposed) showStatus({ text: errText(e), error: true }); }
      finally { if (!disposed) timer = setTimeout(() => void poll(), 600); }
    };
    void startTerminalSession({ workspace })
      .then((handle) => {
        if (!handle) return;
        if (disposed) { void handle.dispose(); return; }
        handleRef.current = handle;
        setProject(handle.scope.project);
        setReady(true);
        void poll();
      })
      .catch((e: unknown) => { if (!disposed) showStatus({ text: errText(e), error: true }); });
    return () => {
      disposed = true;
      if (timer !== undefined) clearTimeout(timer);
      const handle = handleRef.current;
      handleRef.current = null;
      if (handle) void handle.dispose();
    };
  }, [isHost, workspace]);

  const writeInput = useCallback(async (data: string): Promise<boolean> => {
    const handle = handleRef.current;
    if (!handle) {
      setStatus({ text: 'Terminal is not ready yet.', error: true });
      return false;
    }
    try { await handle.write(data); return true; }
    catch (e: unknown) { setStatus({ text: errText(e), error: true }); return false; }
  }, []);

  const resizeTo = useCallback((cols: number, rows: number): void => {
    const handle = handleRef.current;
    if (!handle) return;
    void handle.resize(cols, rows).catch((e: unknown) =>
      setStatus({ text: errText(e), error: true }));
  }, []);

  return { isHost, ready, status, project, writeInput, resizeTo };
}
