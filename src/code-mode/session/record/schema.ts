// Task-record types + structural validation (session spec D1/D2,
// S2-2/S2-4/S2-20/S2-22/S2-24, S5-5, S7-2, P8-9, M-28). Validation is
// structural and separated from repair (record/repair.ts): a malformed
// task is reported by id and never loaded; siblings survive. Unknown
// stored fields are preserved by shallow copies everywhere.
// Summaries (F-12/G-44): store/summaries.ts defines derivation inputs
// structurally and imports nothing from session/; toTaskSummaryInput
// below satisfies that shape (state A-08). `through` = archived-turn
// count: turns[0..through) archived, last archived is turns[through-1].
import type { TaskSummaryInput, TaskTurnFacts } from '../../store/summaries.ts';
import type { AgentMode, Permissions, ToolKind } from '../../bridge/shapes/run.ts';
import type { Turn } from '../../bridge/shapes/session.ts';
import type { TurnAttachment } from '../../bridge/shapes/media.ts';
import { legacyQueuedPromptOf, queuedPromptsOf, scanQueuedList, withQueuedPrompts } from './taskRecordFields.ts';
// S2-15 queue ops live in taskRecordFields.ts; re-exported here so
// existing schema importers (rounds/subagents/useTaskSession) are stable.
export {
  queuedPromptsOf, withQueuedPrompts, mintQueuedPromptId, enqueueQueuedPrompt,
  steerQueuedPrompt, deferAllQueuedPromptsToNextTurn, deferQueuedPromptToNextTurn,
  clearQueuedPrompt, removeQueuedPrompt, popQueuedPrompt, editQueuedPrompt,
  moveQueuedPrompt, reorderQueuedPrompts, promoteQueuedPrompt,
  promoteAllQueuedPrompts, takeNextCurrentQueuedPrompt,
} from './taskRecordFields.ts';
export type { QueueEnqueueOptions } from './taskRecordFields.ts';

/** M-28 manifest fields riding a persisted attachment ref (additive). */
export interface AttachmentManifest {
  revision?: string | number; kind?: string; extractorVersion?: string;
  truncated?: boolean; counts?: Record<string, number>;
  includeNotes?: boolean; formulasMode?: string; [key: string]: unknown;
}
export interface SessionTurnAttachment extends TurnAttachment {
  manifest?: AttachmentManifest;
}
export interface SessionTurn extends Omit<Turn, 'attachments'> {
  id?: string; startedAtMs?: number; finishedAtMs?: number;
  attachments?: SessionTurnAttachment[];
}
export type DeliveryPhase = 'currentTurn' | 'nextTurn';
/** Legacy single-slot queued follow-up (S2-2); mirror of queuedPrompts[0]. */
export interface QueuedPrompt { text: string; deliveryPhase?: DeliveryPhase; id?: string }
/** Stable-id ordered queue item (S2-15/C-13), persisted in the task record. */
export interface QueuedPromptItem { id: string; text: string; deliveryPhase: DeliveryPhase }
/** Per-source instruction enable entry (P8-9); absent entry = enabled. */
export type InstructionEnable = { enabled: boolean; digest?: string; [key: string]: unknown };
/**
 * The single recoverable persisted approval (HST-2): `callId` +
 * `directory` are the persisted contract; other fields are optional
 * bridge echoes preserved when present, never required here.
 */
export interface PersistedPendingApproval {
  callId: string; directory: string; tool?: string; kind?: ToolKind;
  prompt?: string; detail?: string; [key: string]: unknown;
}
export interface TaskPlan { text: string; through: number; version: number }
export interface CheckpointSection { label: string; text: string }
export interface CheckpointSynthesis { through: number; text: string }
export interface TaskCheckpoint {
  through: number; text?: string; sections?: CheckpointSection[];
  complete: boolean; reason?: string; generation?: number;
  synthesis?: CheckpointSynthesis; synthesisAttemptThrough?: number;
  [key: string]: unknown;
}
/** Per-run header snapshot, frozen at run begin (S2-4/G-75). */
export interface RunHeaderSnapshot {
  effectiveModelId: string; contextWindow?: number; codingInputTokens?: number;
  modalityHash?: string; promptVersionDigest: string; wireBytes?: number;
  promptBytes?: number; maxEntries?: number; capturedAtMs?: number;
  [key: string]: unknown;
}
/** C6-7 per-request ledger: accumulated, never assigned. */
export interface TaskLedger {
  wireBytesIn: number; wireBytesOut: number; requestCount: number;
  bucketCounts: Record<string, number>; [key: string]: unknown;
}
export interface TaskRecord {
  id: string; title?: string; archivedAt?: number; favorite?: boolean;
  goal?: { text: string; updatedAt: number };
  projectId?: string; root?: string; mode?: AgentMode; modelId?: string;
  /** Per-task permission toggles (additive); absent = host default at begin_run. */
  permissions?: Permissions;
  turns: SessionTurn[]; queuedPrompt?: QueuedPrompt; queuedPrompts?: QueuedPromptItem[];
  pendingApproval?: PersistedPendingApproval; checkpoint?: TaskCheckpoint;
  plan?: TaskPlan; headerSnapshot?: RunHeaderSnapshot; ledger?: TaskLedger;
  instructionEnables?: Record<string, InstructionEnable>;
  parentTaskId?: string; forkedThrough?: number;
  summaryOrigin?: { sourceTaskId: string; through: number };
  createdAtMs?: number; updatedAtMs?: number; [key: string]: unknown;
}
/** Frozen envelope shape (D1/G-61): rev is envelope-level. */
export interface HistoriesEnvelope { activeId: string | null; tasks: TaskRecord[]; rev: number }

export const DERIVED_TITLE_MAX_CHARS = 80;
function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function nonEmptyString(v: unknown): v is string { return typeof v === 'string' && v !== '' }

/** Extract a reportable id from a malformed record, when one exists. */
export function rejectedTaskId(raw: unknown): string | null {
  return isPlainObject(raw) && nonEmptyString(raw.id) ? raw.id : null;
}
const TURN_ROLES = new Set(['user', 'assistant', 'tool']);
function validateTurn(raw: unknown, index: number, issues: string[]): boolean {
  if (!isPlainObject(raw)) { issues.push(`turn[${index}] is not an object`); return false; }
  if (typeof raw.role !== 'string' || !TURN_ROLES.has(raw.role)) {
    issues.push(`turn[${index}] has no valid role`); return false;
  }
  if (typeof raw.content !== 'string') {
    issues.push(`turn[${index}] content is not a string`); return false;
  }
  if (raw.calls !== undefined) {
    if (!Array.isArray(raw.calls)) { issues.push(`turn[${index}] calls is not an array`); return false; }
    for (const call of raw.calls) {
      if (!isPlainObject(call) || typeof call.id !== 'string' ||
          typeof call.name !== 'string' || typeof call.arguments !== 'string') {
        issues.push(`turn[${index}] has a malformed tool call`); return false;
      }
    }
  }
  return true;
}
export interface TaskValidation { task: TaskRecord | null; issues: string[] }
/** Structural per-task validation (S7-2). Semantic fixes live in repair. */
export function validateTaskRecord(raw: unknown): TaskValidation {
  const issues: string[] = [];
  if (!isPlainObject(raw)) return { task: null, issues: ['task record is not an object'] };
  if (!nonEmptyString(raw.id)) return { task: null, issues: ['task record has no valid id'] };
  if (!Array.isArray(raw.turns)) return { task: null, issues: [`task ${raw.id} turns is not an array`] };
  let ok = true;
  raw.turns.forEach((turn, i) => { if (!validateTurn(turn, i, issues)) ok = false; });
  if (!ok) return { task: null, issues };
  const turns = (raw.turns as SessionTurn[]).map((t) => ({ ...t }));
  const base = { ...raw, turns } as TaskRecord;
  // S2-15 load migration: legacy single slot becomes a one-item list
  // (in-memory; envelope/rev unchanged, persisted on next save).
  const scanned = scanQueuedList(base);
  if (scanned.dropped > 0) issues.push(`queuedPrompts malformed entries dropped (${scanned.dropped})`);
  return { task: withQueuedPrompts(base, queuedPromptsOf(base)), issues };
}
export interface EnvelopeValidation {
  envelope: HistoriesEnvelope | null;
  rejected: { id: string | null; issues: string[] }[]; issues: string[];
}
/** Per-task isolation inside an envelope (S7-2): siblings survive. */
export function validateEnvelope(raw: unknown): EnvelopeValidation {
  if (!isPlainObject(raw) || !Array.isArray(raw.tasks)) {
    return { envelope: null, rejected: [], issues: ['envelope is malformed (no tasks array)'] };
  }
  const issues: string[] = []; const tasks: TaskRecord[] = [];
  const rejected: EnvelopeValidation['rejected'] = [];
  for (const rawTask of raw.tasks) {
    const v = validateTaskRecord(rawTask);
    if (v.task !== null) { tasks.push(v.task); issues.push(...v.issues); }
    else rejected.push({ id: rejectedTaskId(rawTask), issues: v.issues });
  }
  const activeId = typeof raw.activeId === 'string' || raw.activeId === null ? raw.activeId : null;
  if (activeId !== raw.activeId) issues.push('envelope activeId normalised to null');
  const rev = typeof raw.rev === 'number' && Number.isFinite(raw.rev) && raw.rev >= 0 ? Math.floor(raw.rev) : 0;
  return { envelope: { activeId, tasks, rev }, rejected, issues };
}
export function deriveTaskTitle(task: { title?: string; turns: readonly { role: string; content: string }[] }): string {
  if (typeof task.title === 'string' && task.title.trim() !== '') return task.title.trim();
  const first = task.turns.find((t) => t.role === 'user' && t.content.trim() !== '');
  if (first === undefined) return 'Untitled';
  return first.content.replace(/\s+/g, ' ').trim().slice(0, DERIVED_TITLE_MAX_CHARS);
}
/** Legacy single-slot read (S2-2): legacy field wins, else list head. */
export function queuedPromptOf(task: TaskRecord): QueuedPrompt | null {
  const legacy = legacyQueuedPromptOf(task);
  if (legacy !== null) return legacy;
  const head = queuedPromptsOf(task)[0];
  return head === undefined ? null : { text: head.text, deliveryPhase: head.deliveryPhase };
}
export function pendingFactCount(task: TaskRecord): number {
  return (task.pendingApproval !== undefined ? 1 : 0) + queuedPromptsOf(task).length;
}
/**
 * Record permissions home (additive): returns a copy when both toggles
 * are booleans, else `undefined` (absent/malformed = host default at
 * begin_run; validation tolerates an absent field entirely).
 */
export function permissionsOf(task: TaskRecord): Permissions | undefined {
  const p = task.permissions;
  if (p === undefined || p === null || typeof p !== 'object') return undefined;
  if (typeof p.stageEdits !== 'boolean' || typeof p.runChecks !== 'boolean') return undefined;
  return { stageEdits: p.stageEdits, runChecks: p.runChecks };
}
/** Satisfies store TaskSummaryInput structurally (F-12); see header. */
export function toTaskSummaryInput(task: TaskRecord): TaskSummaryInput {
  const turns: TaskTurnFacts[] = task.turns.map((turn) => {
    const facts: TaskTurnFacts = {};
    if (turn.failed === true) facts.failed = true;
    if (typeof turn.startedAtMs === 'number') facts.startedAtMs = turn.startedAtMs;
    if (typeof turn.finishedAtMs === 'number') facts.finishedAtMs = turn.finishedAtMs;
    if (typeof turn.trace?.state === 'string') facts.traceState = turn.trace.state;
    return facts;
  });
  const input: TaskSummaryInput = { id: task.id, title: deriveTaskTitle(task), turns, pendingCount: pendingFactCount(task) };
  if (typeof task.projectId === 'string' && task.projectId !== '') input.projectId = task.projectId;
  if (typeof task.updatedAtMs === 'number') input.updatedAt = task.updatedAtMs;
  return input;
}
// Instruction enables (P8-9, no new file): absent entry = enabled.
// A disabled path is excluded from the refresh set and its digest is
// ignored until re-enabled; re-enable then re-digests on next refresh.
export function instructionEnablesOf(task: TaskRecord): Record<string, InstructionEnable> {
  const out: Record<string, InstructionEnable> = {};
  for (const [path, entry] of Object.entries(task.instructionEnables ?? {})) out[path] = { ...entry };
  return out;
}
export function isInstructionEnabled(task: TaskRecord, path: string): boolean {
  return task.instructionEnables?.[path]?.enabled !== false;
}
export function withInstructionEnabled(task: TaskRecord, path: string, enabled: boolean, digest?: string): TaskRecord {
  const entry: InstructionEnable = { ...task.instructionEnables?.[path], enabled, ...(digest !== undefined ? { digest } : {}) };
  return { ...task, instructionEnables: { ...task.instructionEnables, [path]: entry } };
}
export const setInstructionEnabled = withInstructionEnabled;
/** Refresh digests for enabled explicit entries; disabled paths skipped. */
export function applyInstructionRefresh(task: TaskRecord, digests: readonly { path: string; digest: string }[]): { task: TaskRecord; skipped: string[]; updated: string[] } {
  const skipped: string[] = []; const updated: string[] = []; let enables = task.instructionEnables;
  for (const { path, digest } of digests) {
    if (!isInstructionEnabled(task, path)) { skipped.push(path); continue; }
    const prev = enables?.[path];
    if (prev !== undefined && prev.digest !== digest) { enables = { ...enables, [path]: { ...prev, digest } }; updated.push(path); }
  }
  return { task: enables === task.instructionEnables ? task : { ...task, instructionEnables: enables }, skipped, updated };
}
/** P8-2 refresh set: candidates minus disabled paths, order preserved. */
export function enabledInstructionCandidates<T extends { path: string }>(task: TaskRecord, candidates: readonly T[]): T[] {
  return candidates.filter((candidate) => isInstructionEnabled(task, candidate.path));
}
/** Flag-only header comparison (S2-4): mismatch never blocks a send. */
export function headerSnapshotMismatches(a: RunHeaderSnapshot, b: RunHeaderSnapshot): string[] {
  const fields = ['effectiveModelId', 'contextWindow', 'codingInputTokens', 'modalityHash', 'promptVersionDigest'];
  return fields.filter((f) => a[f] !== b[f]);
}
/** C6-7 accumulation: counts add, bucket counts add per key. */
export function accumulateLedger(prev: TaskLedger | undefined, delta: { wireBytesIn?: number; wireBytesOut?: number; buckets?: Record<string, number> }): TaskLedger {
  const base: TaskLedger = prev ?? { wireBytesIn: 0, wireBytesOut: 0, requestCount: 0, bucketCounts: {} };
  const bucketCounts = { ...base.bucketCounts };
  for (const [k, v] of Object.entries(delta.buckets ?? {})) bucketCounts[k] = (bucketCounts[k] ?? 0) + Math.max(0, Math.floor(v));
  return { ...base, wireBytesIn: base.wireBytesIn + Math.max(0, Math.floor(delta.wireBytesIn ?? 0)), wireBytesOut: base.wireBytesOut + Math.max(0, Math.floor(delta.wireBytesOut ?? 0)), requestCount: base.requestCount + 1, bucketCounts };
}
// Attachment seams (M-28; PLAN F4-T3a). The name screen is the
// session-side frontend contract; content enforcement is catalog/host.
const SECRET_BLOCKED = ['.env', 'credentials', 'id_rsa', 'id_ed25519', '.pem', '.key', '.kdbx', '.p12'];
const SECRET_WARN = ['secret', 'token', 'password', 'passwd'];
export function screenAttachmentName(name: string): { verdict: 'ok' | 'warn' | 'blocked'; reasons: string[] } {
  const base = name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1).toLowerCase();
  const reasons = SECRET_BLOCKED.filter((n) => base === n || base.endsWith(n) || base.startsWith('.env')).map((n) => `name matches secret pattern "${n}"`);
  if (reasons.length > 0) return { verdict: 'blocked', reasons };
  const warned = SECRET_WARN.filter((n) => base.includes(n)).map((n) => `name contains "${n}"`);
  return warned.length > 0 ? { verdict: 'warn', reasons: warned } : { verdict: 'ok', reasons: [] };
}
/**
 * Explicit blocked verdict for read_pdf bbox chunks (M-16/M-29,
 * F4-T3a): blocked on B-CAT; documents ride read_document's
 * derived-text path until the backend supplies bbox chunks.
 */
export const READ_PDF_VERDICT = { status: 'blocked', tool: 'read_pdf', reason: 'read_pdf bbox chunk path is blocked on B-CAT (M-16/M-29); use derived text via read_document' } as const;
export type ReadPdfVerdict = typeof READ_PDF_VERDICT;
