// Pure composition wiring for the Code shell root (CodeModeRoot /
// CodeConversation / InspectorPanes): inspector tab definitions, the
// host-theme resolution, persisted-approval → DecisionCard mapping,
// tray-attachment → turn-attachment mapping, file-reveal routing, and
// task → evidence/context derivations. No React, no DOM, no bridge
// calls — every function here is node-testable and the .tsx
// composition files stay the thin edge over these decisions.

import type { ApprovalWaiterOutcome } from '../bridge/approval.ts';
import type { CodingModel } from '../bridge/shapes/catalog.ts';
import type { AgentMode, Permissions } from '../bridge/shapes/run.ts';
import type { TrayAttachment } from '../conversation/ComposerParts.tsx';
import type { ContextUsageInput } from '../conversation/contextUsage.ts';
import type { DecisionRequest } from '../conversation/DecisionCard.tsx';
import type {
  PersistedPendingApproval, SessionTurnAttachment, TaskRecord,
} from '../session/record/schema.ts';
import type { LiveToolEvent, PendingQuestion, QuestionAnswerInput, SendResult } from '../session/loop/send.ts';
import type { TaskDraft } from '../session/store/draftAdapter.ts';
import type { ContentQueryResult } from '../session/store/indexedAdapter.ts';
import type { EvidenceInput } from '../verification/EvidenceRefs.ts';

// --- Inspector tabs (SurfaceHost pane ids, in strip order) ------------------

export interface InspectorTabDef { id: string; label: string }

/** Real inspector panes replacing the F5 fixture panes (fixture-*
 *  ids survive only behind CodeModeRoot's explicit `fixtures` prop). */
export const INSPECTOR_TABS: readonly InspectorTabDef[] = [
  { id: 'files', label: 'Files' },
  { id: 'review', label: 'Review' },
  { id: 'search', label: 'Search' },
  { id: 'verification', label: 'Verification' },
];

/** Pane id the S-23 Context section mounts in when the host supplies
 *  none: Verification carries the trace/context facts (the F5 seam's
 *  separate Trace fixture pane is gone in the real layout). */
export const DEFAULT_CONTEXT_PANE_ID = 'verification';

// --- Host theme resolution ---------------------------------------------------
// Chat (packages/chat-ui useTheme) resolves light/dark/system and
// writes the resolved value to `document.documentElement[data-theme]`.
// Code tokens key off `[data-theme]` on `.code-mode-root` (explicit)
// or the OS media query (absent attribute). When the host resolved
// light while the OS is dark, an absent attribute let the media query
// paint Code dark under light chrome — so the composition root mirrors
// the host's resolved attribute, falling back to the media query only
// when the host has published nothing.

export type CodeTheme = 'light' | 'dark';

export function resolveCodeTheme(input: {
  explicit?: CodeTheme | null;
  hostTheme?: string | null;
  prefersDark?: boolean;
}): CodeTheme {
  if (input.explicit === 'light' || input.explicit === 'dark') return input.explicit;
  if (input.hostTheme === 'light' || input.hostTheme === 'dark') return input.hostTheme;
  return input.prefersDark === true ? 'dark' : 'light';
}

export interface ShellSession {
  tasks: readonly TaskRecord[];
  activeTaskId: string | null;
  setActiveTask(taskId: string | null): void;
  accountId: string;
  root: string | null;
  models: readonly CodingModel[];
  defaultModelId: string | null;
  catalogNotice: string | null;
  /** Single-flight run facts (coordinator-owned run). */
  busyTaskId: string | null;
  runStartedAtMs: number | null;
  lastOutputAtMs: number | null;
  /** Streaming delta tail for the busy task ('' when idle/other task). */
  liveText: string;
  /** Live waiter approval for the busy task, mapped for DecisionCard. */
  livePendingApproval: DecisionRequest | null;
  pendingQuestion(): PendingQuestion | null;
  answerQuestion(callId: string, answer: QuestionAnswerInput): boolean;
  skipQuestion(callId: string): boolean;
  onLiveTool(cb: (e: LiveToolEvent) => void): () => void;
  notices: readonly string[];
  createTask(): Promise<string | null>;
  sendToTask(taskId: string, text: string, opts: {
    mode: AgentMode; accountId: string; attachments?: SessionTurnAttachment[];
  }): Promise<SendResult>;
  stop(): void;
  decideApproval(callId: string, outcome: ApprovalWaiterOutcome, reason?: string): boolean;
  dropApproval(callId: string): boolean;
  updateTask(taskId: string, patch: TaskPatch): Promise<boolean>;
  deleteTask(taskId: string): Promise<boolean>;
  queuePrompt(taskId: string, text: string, gesture: 'queue' | 'steer'): Promise<boolean>;
  /** Edit-back: pops the head queued item and returns its text. */
  popQueued(taskId: string): Promise<string | null>;
  clearQueued(taskId: string): Promise<boolean>;
  queryContent(query: string): Promise<ContentQueryResult>;
  loadDraft(taskId: string): Promise<TaskDraft | null>;
  saveDraft(taskId: string, draft: TaskDraft): Promise<void>;
  clearDraft(taskId: string): Promise<void>;
  refreshCatalog(): Promise<unknown>;
}

export interface TaskPatch {
  title?: string | null;
  archived?: boolean;
  favorite?: boolean;
  goal?: string | null;
  mode?: AgentMode;
  modelId?: string;
  permissions?: Permissions;
}

// --- Persisted approval → DecisionCard request --------------------------------

/** Map the single persisted approval (HST-2) onto the card's request
 *  shape. Absent tool/kind/prompt degrade to honest read-generic copy;
 *  the card rebuilds ticket options from tool/kind when none ride. */
export function decisionRequestFromPending(
  pending: PersistedPendingApproval | null | undefined,
  recovered = false,
): DecisionRequest | null {
  if (pending === null || pending === undefined || pending.callId === '') return null;
  const request: DecisionRequest = {
    callId: pending.callId,
    tool: typeof pending.tool === 'string' && pending.tool !== '' ? pending.tool : 'tool',
    kind: pending.kind === 'edit' || pending.kind === 'check' ? pending.kind : 'read',
    prompt: typeof pending.prompt === 'string' && pending.prompt !== ''
      ? pending.prompt : 'Approval needed',
    detail: typeof pending.detail === 'string' ? pending.detail : '',
  };
  if (recovered) request.recovered = true;
  return request;
}

// --- Tray attachments → persisted turn attachments ----------------------------

export type TrayAttachmentMapping =
  | { ok: true; attachments: SessionTurnAttachment[] }
  | { ok: false; message: string };

/** Only upload-id refs persist (B-M4): a tray entry without one is a
 *  refused send with a named reason, never a silent strip. */
export function turnAttachmentsFromTray(
  tray: readonly TrayAttachment[],
): TrayAttachmentMapping {
  const attachments: SessionTurnAttachment[] = [];
  for (const item of tray) {
    if (item.uploadId === undefined || item.uploadId === '' ||
        item.uploadId.startsWith('blob:')) {
      return {
        ok: false,
        message: `Attachment “${item.label}” has no upload reference yet — it cannot be sent or saved. Remove it or re-attach the file.`,
      };
    }
    attachments.push({ uploadId: item.uploadId, mime: item.mime ?? 'application/octet-stream' });
  }
  return { ok: true, attachments };
}

/** Draft-persistable tray entries: upload-id refs only (blob URLs and
 *  unuploaded entries stay memory-only, never stored). */
export function draftAttachmentsFromTray(
  tray: readonly TrayAttachment[],
): TaskDraft['attachments'] {
  const kept: NonNullable<TaskDraft['attachments']> = [];
  for (const item of tray) {
    if (item.uploadId === undefined || item.uploadId === '' ||
        item.uploadId.startsWith('blob:')) continue;
    kept.push({
      uploadId: item.uploadId,
      mime: item.mime ?? 'application/octet-stream',
      name: item.label,
    });
  }
  return kept.length > 0 ? kept : undefined;
}

// --- File reveal routing (search/timeline/tree → Files pane) -----------------

export interface FileRevealRequest {
  path: string;
  line?: number | null;
  preview?: boolean;
  nonce: number;
}

export interface RevealState { reveal: FileRevealRequest | null; nonce: number }

export const EMPTY_REVEAL_STATE: RevealState = { reveal: null, nonce: 0 };

/** Pure reveal reducer: every open request mints a fresh nonce so the
 *  same path/line can re-fire (OpenTabs/ProjectTree nonce guards). */
export function revealForPath(
  state: RevealState,
  path: string,
  opts: { line?: number | null; preview?: boolean } = {},
): RevealState {
  if (path === '') return state;
  const nonce = state.nonce + 1;
  return {
    nonce,
    reveal: {
      path, nonce,
      ...(opts.line !== undefined && opts.line !== null ? { line: opts.line } : {}),
      ...(opts.preview !== undefined ? { preview: opts.preview } : {}),
    },
  };
}

/** Search hit → reveal (path + 1-based line from the payload). */
export function revealForSearchMatch(
  state: RevealState,
  match: { path: string; line: number },
): RevealState {
  return revealForPath(state, match.path, { line: match.line, preview: false });
}

// --- Task → trace evidence (Verification pane TraceLedger input) -------------

function firstPathField(argsText: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(argsText);
    if (typeof parsed === 'object' && parsed !== null) {
      const path = (parsed as Record<string, unknown>).path;
      if (typeof path === 'string' && path !== '') return path;
    }
  } catch { /* arguments are display text; absence is honest */ }
  return undefined;
}

/** Evidence rows derivable from a settled task record: one per tool
 *  result (command + bounded output via the ledger's sanitisation),
 *  plus still-open calls as running rows. No live-output rows are
 *  invented — the coordinator exposes none to composition. */
export function evidenceFromTask(task: TaskRecord | null | undefined): EvidenceInput[] {
  if (task === null || task === undefined) return [];
  const calls = new Map<string, { name: string; arguments: string }>();
  for (const turn of task.turns) {
    for (const call of turn.calls ?? []) calls.set(call.id, call);
  }
  const rows: EvidenceInput[] = [];
  const settled = new Set<string>();
  for (const turn of task.turns) {
    if (turn.role !== 'tool') continue;
    const call = turn.toolId !== undefined ? calls.get(turn.toolId) : undefined;
    if (turn.toolId !== undefined) settled.add(turn.toolId);
    const path = call !== undefined ? firstPathField(call.arguments) : undefined;
    rows.push({
      id: turn.toolId ?? `tool-${rows.length}`,
      kind: 'command',
      command: call !== undefined ? `${call.name} ${call.arguments}` : (turn.toolId ?? 'tool result'),
      ...(turn.failed === true ? { state: 'failed' } : {}),
      ...(turn.startedAtMs !== undefined ? { startedAtMs: turn.startedAtMs } : {}),
      ...(turn.finishedAtMs !== undefined ? { finishedAtMs: turn.finishedAtMs } : {}),
      output: turn.content,
      ...(path !== undefined ? { path } : {}),
    });
  }
  for (const turn of task.turns) {
    for (const call of turn.calls ?? []) {
      if (settled.has(call.id)) continue;
      const path = firstPathField(call.arguments);
      rows.push({
        id: call.id, kind: 'command', running: true,
        command: `${call.name} ${call.arguments}`,
        ...(turn.startedAtMs !== undefined ? { startedAtMs: turn.startedAtMs } : {}),
        ...(path !== undefined ? { path } : {}),
      });
    }
  }
  return rows;
}

// --- Task → context usage input (S-23 readout) --------------------------------

/** Exact window facts only: the run header snapshot carries the
 *  window the provider routed; token-used exact counts are not
 *  persisted client-side (wire bytes are not tokens), so no count is
 *  passed through — the readout honestly reports unavailable. */
export function contextUsageFromTask(
  task: TaskRecord | null | undefined,
): ContextUsageInput {
  const snapshot = task?.headerSnapshot;
  if (snapshot === undefined) return {};
  const input: ContextUsageInput = {};
  if (snapshot.contextWindow !== undefined) {
    input.exactWindowTokens = snapshot.contextWindow;
  }
  return input;
}

/** Tool-call count for the Context section "Changes" line. */
export function toolCallCount(task: TaskRecord | null | undefined): number {
  if (task === null || task === undefined) return 0;
  return task.turns.reduce((sum, turn) => sum + (turn.calls?.length ?? 0), 0);
}
