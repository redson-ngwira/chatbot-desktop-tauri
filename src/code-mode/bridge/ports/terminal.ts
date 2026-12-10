// Terminal host wrappers (B-F1 additive pins, M-13/RP-F9a) — the
// only home of the five `terminal_*` command strings (A-01). The
// manifest has no `shapes/terminal.ts`, so the RP-F9a DTOs mirrored
// from `src-tauri/src/terminal/delegates.rs` live with their single
// consumer port here. Session ids are opaque owner-scoped wire ids
// (`(owner, project, generation)`); bridge stores none (B-S11).

import { invoke as tauriInvoke } from '@tauri-apps/api/core';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

/** `terminal_start` result. */
export interface TerminalStarted {
  sessionId: string;
  shellId: string;
  shellPath: string;
  cols: number;
  rows: number;
}

/** `terminal_write` result. */
export interface TerminalWrote {
  bytesWritten: number;
}

/** `terminal_resize` result (echoes the clamped size actually set). */
export interface TerminalResized {
  cols: number;
  rows: number;
}

/** `terminal_close` result: draining | forced | removed. */
export interface TerminalClosed {
  outcome: string;
}

/** One `terminal_list` entry. */
export interface TerminalInfo {
  sessionId: string;
  shellId: string;
  shellPath: string;
  phase: 'alive' | 'draining' | 'exited' | 'closed';
  visible: boolean;
  cols: number;
  rows: number;
  transcriptBytes: number;
  droppedProgressChunks: number;
}

export function terminalStart(
  args: { owner: string; project: string; cols: number; rows: number },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<TerminalStarted> {
  return invoke('terminal_start', {
    owner: args.owner,
    project: args.project,
    cols: args.cols,
    rows: args.rows,
  });
}

export function terminalWrite(
  args: { owner: string; project: string; sessionId: string; data: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<TerminalWrote> {
  return invoke('terminal_write', {
    owner: args.owner,
    project: args.project,
    sessionId: args.sessionId,
    data: args.data,
  });
}

export function terminalResize(
  args: { owner: string; project: string; sessionId: string; cols: number; rows: number },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<TerminalResized> {
  return invoke('terminal_resize', {
    owner: args.owner,
    project: args.project,
    sessionId: args.sessionId,
    cols: args.cols,
    rows: args.rows,
  });
}

export function terminalClose(
  args: { owner: string; project: string; sessionId: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<TerminalClosed> {
  return invoke('terminal_close', {
    owner: args.owner,
    project: args.project,
    sessionId: args.sessionId,
  });
}

/** `terminal_poll_output` result: drained chunks joined + lossy-decoded. */
export interface TerminalPoll {
  text: string;
  chunkCount: number;
  droppedProgressChunks: number;
  transcriptOmittedBytes: number;
  readerDone: boolean;
  phase: 'alive' | 'draining' | 'exited' | 'closed';
}

export function terminalPollOutput(
  args: { owner: string; project: string; sessionId: string; maxChunks?: number },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<TerminalPoll> {
  return invoke('terminal_poll_output', {
    owner: args.owner, project: args.project, sessionId: args.sessionId,
    maxChunks: args.maxChunks,
  });
}

export function terminalList(
  args: { owner: string; project: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<TerminalInfo[]> {
  return invoke('terminal_list', { owner: args.owner, project: args.project });
}
