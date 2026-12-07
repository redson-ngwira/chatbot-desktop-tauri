// Subagent loop half (S2-12/S2-13; PLAN F18, ref-11 in leverage
// order): capability preflight, reserve-before-create with
// rollback + durable parent link, result-only return, one child
// inbox with QueueOnly/TriggerTurn, depth as a durable monotone
// floor, versioned descriptor snapshot. Children are ordinary
// forked tasks (S2-8) — no new storage key, no backend child
// metadata. Transport rides the send coordinator read-only.
// Partial output is never success: only `completed` adopts true.

import type { DescriptorSnapshot, ExtendedDelegationCapabilities, QueueKind, SubagentResult, SubagentStopReason } from '../../../bridge/shapes/delegation.ts';
import { SUBAGENT_DIAGNOSTIC_MAX_BYTES } from '../../../bridge/shapes/delegation.ts';
import type { AgentMode } from '../../../bridge/shapes/run.ts';
import { childDelegationDepth, createFork, persistedDelegationDepth } from '../../record/fork.ts';
import { clearQueuedPrompt, mintQueuedPromptId, withQueuedPrompts, type SessionTurn, type TaskRecord } from '../../record/schema.ts';
import { clipToCap } from '../../window/prune.ts';
import { utf8Bytes } from '../../window/measure.ts';
import type { SendResult, TaskRunCoordinator } from '../run/send.ts';

export { persistedDelegationDepth };
/** The only descriptor version this seam writes/accepts (v1). */
export const DESCRIPTOR_VERSION = 1;

/** Build a versioned descriptor snapshot (composition fields only). */
export function makeDescriptorSnapshot(input: { provider?: string; model?: string; effort?: string; persona?: string; toolFilter?: readonly string[]; version?: number }): DescriptorSnapshot {
  return {
    version: input.version ?? DESCRIPTOR_VERSION,
    ...(input.provider !== undefined ? { provider: input.provider } : {}),
    ...(input.model !== undefined ? { model: input.model } : {}),
    ...(input.effort !== undefined ? { effort: input.effort } : {}),
    ...(input.persona !== undefined ? { persona: input.persona } : {}),
    ...(input.toolFilter !== undefined ? { toolFilter: [...input.toolFilter] } : {}),
  };
}

/** Read the persisted descriptor snapshot off a child record, if valid. */
export function descriptorOf(task: TaskRecord): DescriptorSnapshot | undefined {
  const raw: unknown = task.descriptor;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const d = raw as Record<string, unknown>;
  if (typeof d.version !== 'number' || !Number.isFinite(d.version)) return undefined;
  const out: DescriptorSnapshot = { version: d.version };
  for (const key of ['provider', 'model', 'effort', 'persona'] as const) if (typeof d[key] === 'string') out[key] = d[key] as string;
  if (Array.isArray(d.toolFilter) && d.toolFilter.every((t) => typeof t === 'string')) out.toolFilter = [...d.toolFilter];
  return out;
}

export interface SubagentPreflightInput {
  parent: TaskRecord; descriptor: DescriptorSnapshot;
  /** RP-I1 payload (+ additive delegation caps when advertised). */
  capabilities: ExtendedDelegationCapabilities;
  /** Catalog fact for the requested model, when the caller has it. */
  modelTools?: boolean;
  /** Live child count the registry reports, when supplied. */
  activeChildren?: number;
}
export type SubagentPreflight =
  | { ok: true; depthFloor: number; descriptor: DescriptorSnapshot }
  | { ok: false; reason: string };

/**
 * Capability preflight before any creation (ref-11 pattern 1):
 * unsupported version, non-tool model, tool filter outside the
 * advertised tools, depth beyond an advertised cap, or a full
 * registry are refused here — no child is created. Absent caps
 * are "not advertised", never invented limits.
 */
export function preflightSubagentSpawn(input: SubagentPreflightInput): SubagentPreflight {
  const { descriptor, capabilities } = input;
  if (descriptor.version !== DESCRIPTOR_VERSION) return { ok: false, reason: `Unsupported descriptor version ${descriptor.version}; this seam writes version ${DESCRIPTOR_VERSION}.` };
  if (input.modelTools !== undefined && input.modelTools !== true) return { ok: false, reason: 'The requested model does not support tools, so a child run cannot start.' };
  for (const tool of descriptor.toolFilter ?? []) if (!capabilities.tools.includes(tool)) return { ok: false, reason: `Tool "${tool}" is not available for a child run.` };
  const depthFloor = childDelegationDepth(input.parent);
  if (capabilities.maxDepth !== undefined && depthFloor > capabilities.maxDepth) return { ok: false, reason: `Child depth ${depthFloor} exceeds the advertised maximum depth ${capabilities.maxDepth}.` };
  if (capabilities.maxConcurrentRuns !== undefined && input.activeChildren !== undefined && input.activeChildren >= capabilities.maxConcurrentRuns) return { ok: false, reason: 'The run registry is full; no child slot is available.' };
  return { ok: true, depthFloor, descriptor };
}

export interface SpawnReservation {
  child: TaskRecord; descriptor: DescriptorSnapshot; depthFloor: number;
  readonly released: boolean; readonly committed: boolean;
  /** Release the slot (idempotent; no-op once committed). */
  release(): void;
  /** Commit after the child session exists (release becomes no-op). */
  commit(): void;
}
export type ReserveSubagentResult =
  | { ok: true; reservation: SpawnReservation }
  | { ok: false; reason: string };

async function reserveInner(input: {
  parent: TaskRecord; childId: string; through: number; descriptor: DescriptorSnapshot;
  capabilities: ExtendedDelegationCapabilities; modelTools?: boolean; activeChildren?: number;
  persist?: (task: TaskRecord) => Promise<void>;
  onAcquire?: (depthFloor: number) => void; onRelease?: () => void;
}): Promise<ReserveSubagentResult> {
  const preflight = preflightSubagentSpawn({ parent: input.parent, descriptor: input.descriptor, capabilities: input.capabilities, modelTools: input.modelTools, activeChildren: input.activeChildren });
  if (!preflight.ok) return preflight;
  const forked = createFork(input.parent, { id: input.childId, through: input.through });
  const child: TaskRecord = { ...forked, delegationDepth: preflight.depthFloor, descriptor: preflight.descriptor };
  let released = false; let committed = false;
  const reservation: SpawnReservation = {
    child, descriptor: preflight.descriptor, depthFloor: preflight.depthFloor,
    get released() { return released; }, get committed() { return committed; },
    release() { if (released || committed) return; released = true; input.onRelease?.(); },
    commit() { committed = true; },
  };
  // Reserve-before-create: slot first, then the durable parent
  // link (parentTaskId on the child) is persisted strictly before
  // any child session exists. Persist failure rolls back.
  input.onAcquire?.(preflight.depthFloor);
  try { await input.persist?.(child); }
  catch { reservation.release(); return { ok: false, reason: 'The child task could not be saved before creation; nothing was started.' }; }
  return { ok: true, reservation };
}

/**
 * Reserve a child slot and persist its durable parent link before
 * creation (ref-11 pattern 2). `persist` is caller-supplied
 * (strict-tier writer save); acquire/release mirror the slot
 * count the caller/registry owns.
 */
export function reserveSubagentSpawn(input: Parameters<typeof reserveInner>[0]): Promise<ReserveSubagentResult> {
  return reserveInner(input);
}

export interface ChildMessageDelivery { task: TaskRecord; queue: QueueKind; wake: boolean }

/**
 * Queue a message into the child inbox (§D5 delivery phase):
 * QueueOnly parks at `nextTurn` (never redirects a turn under way,
 * never wakes); TriggerTurn stages `currentTurn` and flags wake.
 */
export function queueChildMessage(task: TaskRecord, text: string, queue: QueueKind): ChildMessageDelivery {
  // One child inbox (S2-12): single canonical item, legacy mirror kept.
  const item = { id: mintQueuedPromptId(task, []), text, deliveryPhase: queue === 'TriggerTurn' ? 'currentTurn' as const : 'nextTurn' as const };
  return { task: withQueuedPrompts(task, [item]), queue, wake: queue === 'TriggerTurn' };
}

export interface DeliverChildMessageResult { task: TaskRecord; queue: QueueKind; triggered: boolean; sendResult?: SendResult }

/**
 * Deliver through the send coordinator seam. QueueOnly always
 * queues. TriggerTurn wakes only an idle child: the queued slot
 * is cleared and the text rides the send as its user turn (never
 * delivered twice). A busy coordinator keeps `currentTurn` queued
 * for the next step boundary; a refused send is reported verbatim.
 */
export async function deliverChildMessage(input: {
  task: TaskRecord; text: string; queue: QueueKind;
  coordinator?: Pick<TaskRunCoordinator, 'send' | 'running'>;
  mode: AgentMode; root: string; accountId: string;
}): Promise<DeliverChildMessageResult> {
  const queued = queueChildMessage(input.task, input.text, input.queue);
  if (input.queue !== 'TriggerTurn' || input.coordinator === undefined || input.coordinator.running) return { task: queued.task, queue: input.queue, triggered: false };
  const sendResult = await input.coordinator.send({ task: clearQueuedPrompt(input.task), text: input.text, mode: input.mode, root: input.root, accountId: input.accountId });
  return { task: sendResult.task, queue: input.queue, triggered: sendResult.runId !== undefined, sendResult };
}

/** Result-only return from a finished child (last non-empty assistant message). */
export function subagentResultFromTask(task: TaskRecord, stopReason: SubagentStopReason, structured?: unknown): SubagentResult {
  let output = '';
  for (let i = task.turns.length - 1; i >= 0; i -= 1) {
    const turn = task.turns[i];
    if (turn.role === 'assistant' && turn.content.trim() !== '') { output = turn.content; break; }
  }
  return { output, stopReason, diagnosticTruncated: false, success: stopReason === 'completed', ...(structured !== undefined ? { structured } : {}) };
}

/** Sanitize a diagnostic to the ≤4096 B cap (marker included). */
export function sanitizeDiagnostic(diagnostic: string | undefined): string | undefined {
  if (diagnostic === undefined || diagnostic === '') return undefined;
  if (utf8Bytes(diagnostic) <= SUBAGENT_DIAGNOSTIC_MAX_BYTES) return diagnostic;
  let clipped = clipToCap(diagnostic, SUBAGENT_DIAGNOSTIC_MAX_BYTES, 'subagent-diagnostic').text;
  // clipToCap can overshoot by a byte on multibyte text; the cap
  // here is a hard adoption bound, so trim until it holds.
  while (utf8Bytes(clipped) > SUBAGENT_DIAGNOSTIC_MAX_BYTES) clipped = [...clipped].slice(0, -1).join('');
  return clipped;
}

export interface AdoptedSubagentResult { success: boolean; result: SubagentResult; turn: SessionTurn }

/**
 * Adopt a child result into the parent as one injection turn:
 * output + stop reason always, sanitized diagnostic when present.
 * Only `completed` is success; partial output is labelled so.
 */
export function adoptSubagentResult(result: SubagentResult, childTaskId: string): AdoptedSubagentResult {
  const diagnostic = sanitizeDiagnostic(result.diagnostic);
  const sanitized: SubagentResult = {
    output: result.output, stopReason: result.stopReason,
    diagnosticTruncated: result.diagnosticTruncated === true || (diagnostic !== undefined && result.diagnostic !== undefined && diagnostic !== result.diagnostic),
    success: result.stopReason === 'completed',
    ...(result.structured !== undefined ? { structured: result.structured } : {}),
    ...(result.changedFiles !== undefined ? { changedFiles: result.changedFiles } : {}),
    ...(diagnostic !== undefined ? { diagnostic } : {}),
  };
  const success = result.stopReason === 'completed';
  const lines = [`Subagent result (${childTaskId}): stop reason ${result.stopReason}.`, result.output.trim() !== '' ? result.output : '(no output)'];
  if (!success) lines.push('[partial output — not a success]');
  if (diagnostic !== undefined) lines.push(`[diagnostic] ${diagnostic}`);
  return { success, result: sanitized, turn: { role: 'user', content: lines.join('\n'), trace: { state: 'subagent-result', childTaskId, stopReason: result.stopReason, success } } };
}

/** Map a send-coordinator stop reason onto the child result axis. */
export function stopReasonFromSend(result: Pick<SendResult, 'stopReason'>): SubagentStopReason {
  switch (result.stopReason) {
    case 'done': return 'completed';
    case 'stopped': return 'aborted';
    case 'max-rounds':
    case 'call-limit': return 'max-tokens';
    default: return 'error';
  }
}

export interface SpawnSubagentResult {
  ok: boolean; reason?: string; reservation?: SpawnReservation;
  childTask: TaskRecord; result?: SubagentResult; sendResult?: SendResult;
}

/**
 * Spawn seam: preflight + reserve (durable link persisted first),
 * then deliver the prompt. With a coordinator, TriggerTurn is the
 * default: the child runs now and its reservation commits; a send
 * refused before begin releases the reservation (rollback) and
 * reports the refusal. Without a coordinator — or QueueOnly —
 * the prompt stays queued on the persisted child for a later wake.
 */
export async function spawnSubagent(input: {
  parent: TaskRecord; childId: string; through: number; descriptor: DescriptorSnapshot; prompt: string;
  capabilities: ExtendedDelegationCapabilities; modelTools?: boolean; activeChildren?: number;
  persist?: (task: TaskRecord) => Promise<void>;
  onAcquire?: (depthFloor: number) => void; onRelease?: () => void;
  coordinator?: Pick<TaskRunCoordinator, 'send' | 'running'>; queue?: QueueKind;
  mode: AgentMode; root: string; accountId: string;
}): Promise<SpawnSubagentResult> {
  const reserved = await reserveInner(input);
  if (!reserved.ok) return { ok: false, reason: reserved.reason, childTask: input.parent };
  const { reservation } = reserved;
  const queue = input.queue ?? (input.coordinator !== undefined ? 'TriggerTurn' : 'QueueOnly');
  const delivered = await deliverChildMessage({ task: reservation.child, text: input.prompt, queue, coordinator: input.coordinator, mode: input.mode, root: input.root, accountId: input.accountId });
  if (delivered.sendResult !== undefined && delivered.sendResult.runId === undefined) {
    reservation.release();
    return { ok: false, reason: delivered.sendResult.errorMessage ?? 'The child run was refused before it began.', reservation, childTask: delivered.task, sendResult: delivered.sendResult };
  }
  reservation.commit();
  const result = delivered.sendResult !== undefined ? subagentResultFromTask(delivered.task, stopReasonFromSend(delivered.sendResult)) : undefined;
  return { ok: true, reservation, childTask: delivered.task, ...(result !== undefined ? { result } : {}), ...(delivered.sendResult !== undefined ? { sendResult: delivered.sendResult } : {}) };
}
