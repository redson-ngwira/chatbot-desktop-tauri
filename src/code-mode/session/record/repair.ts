// Load reconciliation (session spec D2/D2a, S2-3, S7-1): approval
// recovery against the §D2 allowlist + bounds, interrupted-tail
// synthetic settling with verbatim §D2a markers, queue/plan/
// checkpoint validation. Field faults invalidate individually;
// repair is separated from structural validation (record/schema.ts).
import type { ReconcileVerdictKind } from '../../bridge/shapes/proposal.ts';
import { PLAN_CLIP_CHARS } from '../window/limits.ts';
import type { PersistedPendingApproval, QueuedPrompt, SessionTurn, TaskRecord } from './schema.ts';
import { queuedPromptsOf, scanQueuedList, withQueuedPrompts } from './taskRecordFields.ts';

/** Verbatim pins (D2a / protocol.rs). Fixtures pin these literals. */
export const SETTLE_MARKER_STARTED = 'The previous run ended before this tool result was saved.';
export const SETTLE_MARKER_NOT_STARTED = 'The previous run ended before this tool result was saved. It did not start, so it is safe to run again.';
export const APPROVAL_ARG_STRING_MAX_BYTES = 1_024;
export const APPROVAL_ARGS_TOTAL_MAX_BYTES = 4_096;

/** §D2 allowlist (read-only/idempotent); fields mirror host parser tables. */
const RECOVERABLE_ARGS: Record<string, { allowed: readonly string[]; required: readonly string[] }> = {
  list_files: { allowed: ['path'], required: [] },
  read_file: { allowed: ['path'], required: ['path'] },
  read_document: { allowed: ['path'], required: ['path'] },
  find_paths: { allowed: ['query', 'include', 'mode'], required: ['query'] },
  search_files: { allowed: ['query', 'include', 'mode'], required: ['query'] },
  project_matches: { allowed: ['query', 'include', 'mode'], required: ['query'] },
  git_status: { allowed: [], required: [] },
  project_context: { allowed: [], required: [] },
};
export const RECOVERABLE_APPROVAL_TOOLS: readonly string[] = Object.freeze(Object.keys(RECOVERABLE_ARGS));

export type ApprovalRecoveryAction = 'none' | 'clear-resolved' | 'restore' | 'settle-started' | 'settle-not-started';
export interface ApprovalRecoveryVerdict { action: ApprovalRecoveryAction; callId: string | null; tool: string | null; reason: string }
export interface ReconcileOptions {
  projectRoot?: string; directoryInsideRoot?: (d: string) => boolean;
  /** True when a ticket/journal record existed for the pending call. */
  hasTicketOrJournalRecord?: boolean;
  /** Bridge journal verdict (RP-A2 payload, S7-1) when available. */
  journalVerdict?: ReconcileVerdictKind;
}
const encoder = new TextEncoder();
const utf8Bytes = (t: string) => encoder.encode(t).length;
interface TailCall { callId: string; tool: string; argumentsText: string; turnIndex: number }
function findCall(task: TaskRecord, callId: string): TailCall | null {
  for (let i = task.turns.length - 1; i >= 0; i -= 1) {
    for (const call of task.turns[i].calls ?? []) {
      if (call.id === callId) return { callId, tool: call.name, argumentsText: call.arguments, turnIndex: i };
    }
  }
  return null;
}
function isResolved(task: TaskRecord, callId: string, after: number): boolean {
  return task.turns.slice(after + 1).some((t) => t.role === 'tool' && t.toolId === callId);
}
function directoryOk(pending: PersistedPendingApproval, opts: ReconcileOptions): boolean {
  const d = pending.directory;
  if (typeof d !== 'string' || d === '' || d.includes('\0')) return false;
  if (opts.directoryInsideRoot !== undefined) return opts.directoryInsideRoot(d);
  if (opts.projectRoot) { const r = opts.projectRoot.replace(/\/+$/, ''); return d === r || d.startsWith(`${r}/`); }
  return true;
}
function stringsBounded(v: unknown): boolean {
  if (typeof v === 'string') return utf8Bytes(v) <= APPROVAL_ARG_STRING_MAX_BYTES;
  if (Array.isArray(v)) return v.every(stringsBounded);
  if (typeof v === 'object' && v !== null) return Object.values(v).every(stringsBounded);
  return true;
}
/** §D2 bounds: parseable object, known fields only, size caps. Null = ok. */
function argsFault(tool: string, text: string): string | null {
  const spec = RECOVERABLE_ARGS[tool];
  if (spec === undefined) return `tool "${tool}" is not in the recovery allowlist`;
  if (utf8Bytes(text) > APPROVAL_ARGS_TOTAL_MAX_BYTES) return 'serialised arguments exceed 4096 bytes';
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return 'arguments are not parseable JSON'; }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return 'arguments are not a JSON object';
  const rec = parsed as Record<string, unknown>;
  for (const f of Object.keys(rec)) if (!spec.allowed.includes(f)) return `unknown argument field "${f}" for ${tool}`;
  for (const f of spec.required) if (typeof rec[f] !== 'string' || rec[f] === '') return `required argument "${f}" missing for ${tool}`;
  return stringsBounded(rec) ? null : 'a string argument exceeds 1024 bytes';
}
/**
 * Approval recovery verdict (S2-1/S2-3/S7-1). Restore only for an
 * unresolved allowlisted read call with bounded args and present
 * in-root directory; else settle honestly: outcome-unknown for
 * anything that may have run, not-started only with no ticket/journal
 * record for the call.
 */
export function assessApprovalRecovery(task: TaskRecord, opts: ReconcileOptions = {}): ApprovalRecoveryVerdict {
  const pending = task.pendingApproval;
  if (pending === undefined || typeof pending.callId !== 'string' || pending.callId === '') {
    return { action: 'none', callId: null, tool: null, reason: 'no-pending-approval' };
  }
  const callId = pending.callId; const found = findCall(task, callId);
  if (found !== null && isResolved(task, callId, found.turnIndex)) {
    return { action: 'clear-resolved', callId, tool: found.tool, reason: 'call-already-resolved' };
  }
  if (opts.journalVerdict === 'not-started') return { action: 'settle-not-started', callId, tool: found?.tool ?? null, reason: 'journal-not-started' };
  if (found === null) return { action: 'settle-not-started', callId, tool: null, reason: 'call-not-found-in-tail' };
  if (opts.journalVerdict === 'applied' || opts.journalVerdict === 'conflict' || opts.journalVerdict === 'unknown') {
    return { action: 'settle-started', callId, tool: found.tool, reason: `journal-${opts.journalVerdict}` };
  }
  const fault = argsFault(found.tool, found.argumentsText);
  if (fault !== null) return { action: 'settle-started', callId, tool: found.tool, reason: fault };
  if (!directoryOk(pending, opts)) return { action: 'settle-started', callId, tool: found.tool, reason: 'directory-missing-or-outside-root' };
  return { action: 'restore', callId, tool: found.tool, reason: 'recoverable-read-call' };
}
export interface SettleResult { task: TaskRecord; settledCallIds: string[]; marker: string | null }
/**
 * Synthetic closers for unresolved calls in the tail assistant batch
 * (S2-3): same `trace.state:"interrupted"` shape for both closers;
 * the content marker distinguishes started vs not-started.
 */
export function settleInterruptedTail(task: TaskRecord, opts: { marker?: string; onlyCallId?: string } = {}): SettleResult {
  const marker = opts.marker ?? SETTLE_MARKER_STARTED;
  let lastAssistant = -1;
  for (let i = task.turns.length - 1; i >= 0; i -= 1) {
    const t = task.turns[i];
    if (t.role === 'assistant' && (t.calls?.length ?? 0) > 0) { lastAssistant = i; break; }
    if (t.role === 'user') break;
  }
  if (lastAssistant < 0) return { task, settledCallIds: [], marker: null };
  const batch = task.turns[lastAssistant];
  const unresolved = (batch.calls ?? []).filter((c) => (opts.onlyCallId === undefined || c.id === opts.onlyCallId) && !isResolved(task, c.id, lastAssistant));
  if (unresolved.length === 0) return { task, settledCallIds: [], marker: null };
  const closers: SessionTurn[] = unresolved.map((c) => ({ role: 'tool', toolId: c.id, content: marker, trace: { state: 'interrupted' } }));
  return { task: { ...task, turns: [...task.turns, ...closers] }, settledCallIds: unresolved.map((c) => c.id), marker };
}
const MODES = new Set(['ask', 'plan', 'build']);
function without<T extends object>(obj: T, key: string): T {
  const copy = { ...obj } as Record<string, unknown>; delete copy[key]; return copy as T;
}
function repairQueue(task: TaskRecord, issues: string[]): TaskRecord {
  const raw: unknown = task.queuedPrompt;
  const rawList: unknown = task.queuedPrompts;
  if (raw === undefined && rawList === undefined) return task;
  // S2-15: validate the list, migrate the legacy single slot (mirror kept).
  const scanned = scanQueuedList(task);
  if (scanned.dropped > 0) issues.push(`queuedPrompts malformed entries dropped (${scanned.dropped})`);
  if (Array.isArray(rawList) && rawList.some((e) => typeof e === 'object' && e !== null && !Array.isArray(e) && typeof (e as QueuedPrompt).text === 'string' && (e as QueuedPrompt).deliveryPhase !== undefined && (e as QueuedPrompt).deliveryPhase !== 'currentTurn' && (e as QueuedPrompt).deliveryPhase !== 'nextTurn')) {
    issues.push('queuedPrompts deliveryPhase normalised to currentTurn');
  }
  if (scanned.items.length === 0) {
    if (typeof raw === 'string') {
      issues.push(raw === '' ? 'queuedPrompt empty string dropped' : 'queuedPrompt legacy string normalised');
    } else if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
      const q = raw as QueuedPrompt;
      if (typeof q.text !== 'string') issues.push('queuedPrompt without text dropped');
      else if (q.deliveryPhase !== undefined && q.deliveryPhase !== 'currentTurn' && q.deliveryPhase !== 'nextTurn') {
        issues.push('queuedPrompt deliveryPhase normalised to currentTurn');
      }
    } else if (raw !== undefined) {
      issues.push('queuedPrompt malformed dropped');
    }
  }
  return withQueuedPrompts(task, queuedPromptsOf(task));
}
function repairPlan(task: TaskRecord, issues: string[]): TaskRecord {
  if (task.plan === undefined) return task;
  const p = task.plan;
  const valid = typeof p.text === 'string' && p.text.length <= PLAN_CLIP_CHARS && Number.isInteger(p.through) && p.through >= 0 && p.through <= task.turns.length;
  if (valid) return task;
  issues.push('plan invalidated (bound violated)'); return without(task, 'plan');
}
/** Prefix-length invariant: last archived turn must not be a tool turn. */
export function isThroughValid(through: number, turns: readonly SessionTurn[]): boolean {
  if (!Number.isInteger(through) || through < 0 || through > turns.length) return false;
  return through === 0 || turns[through - 1]?.role !== 'tool';
}
function repairCheckpoint(task: TaskRecord, issues: string[]): TaskRecord {
  if (task.checkpoint === undefined) return task;
  const cp = task.checkpoint;
  if (!isThroughValid(cp.through, task.turns)) { issues.push('checkpoint invalidated (through invariant violated)'); return without(task, 'checkpoint'); }
  if (cp.synthesis !== undefined && !isThroughValid(cp.synthesis.through, task.turns)) {
    issues.push('checkpoint synthesis invalidated (through invariant violated)');
    const { synthesis: _drop, ...rest } = cp; return { ...task, checkpoint: rest };
  }
  return task;
}
export interface ReconcileResult { task: TaskRecord; issues: string[]; approval: ApprovalRecoveryVerdict; settledCallIds: string[] }
/**
 * Full load-time reconcile for one structurally-valid task (§D2):
 * mode/queue/plan/checkpoint validation, approval recovery,
 * interrupted-tail settling. New record; unknown fields preserved.
 * Bare-tail default is the started (outcome-unknown) closer unless
 * the caller asserts not-started facts via opts.
 */
export function reconcileTask(task: TaskRecord, opts: ReconcileOptions & { bareTail?: 'started' | 'not-started' } = {}): ReconcileResult {
  const issues: string[] = [];
  let current = task;
  if (current.mode !== undefined && !MODES.has(current.mode)) { issues.push('mode invalidated (unknown mode value)'); current = without(current, 'mode'); }
  current = repairQueue(current, issues);
  current = repairPlan(current, issues);
  current = repairCheckpoint(current, issues);
  const approval = assessApprovalRecovery(current, opts);
  let settledCallIds: string[] = [];
  if (approval.action === 'settle-started' || approval.action === 'settle-not-started') {
    const marker = approval.action === 'settle-started' ? SETTLE_MARKER_STARTED : SETTLE_MARKER_NOT_STARTED;
    const settled = settleInterruptedTail(current, { marker, onlyCallId: approval.callId ?? undefined });
    current = without(settled.task, 'pendingApproval');
    settledCallIds = settled.settledCallIds;
    if (settled.marker === null) issues.push(`approval settled (${approval.reason})`);
  } else if (approval.action === 'clear-resolved') {
    current = without(current, 'pendingApproval');
  }
  if (task.pendingApproval === undefined) {
    const started = (opts.bareTail ?? 'started') === 'started' || opts.hasTicketOrJournalRecord === true || opts.journalVerdict === 'applied' || opts.journalVerdict === 'conflict' || opts.journalVerdict === 'unknown';
    const marker = opts.journalVerdict === 'not-started' || !started ? SETTLE_MARKER_NOT_STARTED : SETTLE_MARKER_STARTED;
    const settled = settleInterruptedTail(current, { marker });
    if (settled.settledCallIds.length > 0) { current = settled.task; settledCallIds = [...settledCallIds, ...settled.settledCallIds]; }
  }
  return { task: current, issues, approval, settledCallIds };
}
