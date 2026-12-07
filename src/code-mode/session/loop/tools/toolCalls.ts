// Tool-call execution (D5, S2-1/S2-3, I2-7): prepare -> approve -> execute via bridge tickets. Waiters in-memory by callId; persisted contract is the single `{callId, directory}` approval written strict BEFORE the ask (failure blocks execute, G-61). Recovery clears the marker before consuming a fresh ticket, re-prepares and re-asks — NEVER auto-approve. Doom guard mirrors Rust RP-G4 pins (4th identical prepare refused). Nothing ticket-shaped persisted (HST-2).
import { buildApprovalPrompt, type ApprovalWaiterOutcome } from '../../../bridge/approval.ts';
import type { Decision, PrepareResult, ToolResult } from '../../../bridge/shapes/run.ts';
import type { ToolCall } from '../../../bridge/shapes/session.ts';
import type { PersistedPendingApproval, SessionTurn } from '../../record/schema.ts';
import { LIVE_OUTPUT_TAIL_CAP_BYTES, TOOL_ARGUMENT_CAP_BYTES } from '../../window/limits.ts';
import { utf8Bytes } from '../../window/measure.ts';
import { DOOM_LOOP_REFUSAL, DUPLICATE_ID_REFUSAL, isInstructionRefreshingTouch, serialiseStable, sha256Hex } from '../policy/guidance.ts';
import { ASK_QUESTION_TOOL, QUESTION_INVALID_REFUSAL, QuestionWaiterRegistry, normaliseQuestionArgs, questionAnswerContent, type OnPendingQuestion, type PendingQuestion, type QuestionAnswerInput } from './questions.ts';
export { ASK_QUESTION_TOOL, QUESTION_INVALID_REFUSAL, normaliseQuestionArgs, questionAnswerContent } from './questions.ts';
export type { NormalisedQuestion, OnPendingQuestion, PendingQuestion, QuestionAnswer, QuestionAnswerInput, QuestionOption, QuestionResolution } from './questions.ts';

export { DOOM_LOOP_REFUSAL, DUPLICATE_ID_REFUSAL };
/** Identical prepares tolerated before refusal (Rust IDENTICAL_PREPARE_LIMIT). */
export const IDENTICAL_PREPARE_LIMIT = 3;
export const ARGUMENT_CAP_REFUSAL = 'Tool arguments exceed the 32 KiB limit and were refused.';
export const ARGUMENT_PARSE_REFUSAL = 'Tool arguments are not valid JSON and were refused.';
export const TOOL_SKIPPED = 'Tool call skipped.';

/** Live tool-row event (producer seam): prepared -> running -> settled. */
export interface LiveToolEvent { callId: string; name: string; args: unknown; phase: 'prepared' | 'running' | 'settled'; output?: string }
export type OnLiveTool = (e: LiveToolEvent) => void;
/** Deep-cloned, 32 KiB-bounded args for live rows (existing cap). */
export function sanitiseLiveToolArgs(args: unknown): unknown {
  let text = ''; try { text = serialiseStable(args); } catch { text = String(args); }
  if (utf8Bytes(text) > TOOL_ARGUMENT_CAP_BYTES) return boundLiveOutput(text).text;
  try { return JSON.parse(text) as unknown; } catch { return text; }
}

export interface ToolPorts {
  prepare(id: string, name: string, args: unknown): Promise<PrepareResult>;
  execute(ticketId: string, decision?: Decision, declineReason?: string): Promise<ToolResult>;
}
export type WaiterResolutionOrigin = 'decision' | 'stop' | 'abort' | 'dropped' | 'resolved-elsewhere';
export interface WaiterResolution { outcome: ApprovalWaiterOutcome | 'resolved-elsewhere'; origin: WaiterResolutionOrigin; reason?: string }
interface WaiterEntry { originTurnId: string; resolve: (r: WaiterResolution) => void; settled: boolean; onAbort?: () => void }

/** In-memory waiters by callId (S2-1/G-52): resolve-once — first of {decision, stop, abort, resolved-elsewhere} wins and clears; duplicates ignored; drop self-removes; stop resolves skip, never approve. */
export class WaiterRegistry {
  private readonly waiters = new Map<string, WaiterEntry>();
  register(callId: string, originTurnId: string, signal?: AbortSignal): Promise<WaiterResolution> {
    return new Promise<WaiterResolution>((resolve) => {
      const entry: WaiterEntry = { originTurnId, resolve, settled: false };
      const finish = (r: WaiterResolution): void => {
        if (entry.settled) return;
        entry.settled = true; this.waiters.delete(callId);
        if (entry.onAbort && signal) signal.removeEventListener('abort', entry.onAbort);
        resolve(r);
      };
      entry.resolve = finish;
      if (signal) {
        if (signal.aborted) { finish({ outcome: 'skip', origin: 'abort' }); return; }
        entry.onAbort = () => finish({ outcome: 'skip', origin: 'abort' });
        signal.addEventListener('abort', entry.onAbort, { once: true });
      }
      this.waiters.set(callId, entry);
    });
  }
  decide(callId: string, outcome: ApprovalWaiterOutcome, reason?: string): boolean {
    const entry = this.waiters.get(callId); if (entry === undefined) return false;
    entry.resolve({ outcome, origin: 'decision', ...(reason !== undefined ? { reason } : {}) }); return true;
  }
  resolveElsewhere(callId: string): boolean {
    const entry = this.waiters.get(callId); if (entry === undefined) return false;
    entry.resolve({ outcome: 'resolved-elsewhere', origin: 'resolved-elsewhere' }); return true;
  }
  drop(callId: string): boolean {
    const entry = this.waiters.get(callId); if (entry === undefined) return false;
    entry.resolve({ outcome: 'skip', origin: 'dropped' }); return true;
  }
  /** First stop resolves every pending waiter with `skip` (HST-3). */
  stopAll(): number {
    let count = 0;
    for (const entry of [...this.waiters.values()]) { entry.resolve({ outcome: 'skip', origin: 'stop' }); count += 1; }
    return count;
  }
  has(callId: string): boolean { return this.waiters.has(callId); }
  get size(): number { return this.waiters.size; }
}

export interface ToolCallOutcome { content: string; failed: boolean; skipped: boolean; trace: Record<string, unknown>; instructionTouch: boolean; attachments?: SessionTurn['attachments'] }
export interface ExecuteToolCallOptions { signal?: AbortSignal; originTurnId: string; visionCapable?: boolean; onLiveOutput?: (text: string) => void; onLiveTool?: OnLiveTool }
export interface ToolRunnerDeps {
  ports: ToolPorts; directory: string;
  persistPending(approval: PersistedPendingApproval): Promise<void>;
  clearPersisted(): Promise<void>;
  onLiveTool?: OnLiveTool; onPendingQuestion?: OnPendingQuestion; now?: () => number;
  scheduleTimeout?: (fn: () => void, ms: number) => unknown; cancelTimeout?: (handle: unknown) => void;
}

/** Keep the 32 KiB tail (G-74 live-output retention), counting omitted bytes. */
export function boundLiveOutput(text: string): { text: string; omittedBytes: number } {
  const total = utf8Bytes(text); if (total <= LIVE_OUTPUT_TAIL_CAP_BYTES) return { text, omittedBytes: 0 };
  let out = ''; let bytes = 0; const chars = [...text];
  for (let i = chars.length - 1; i >= 0; i -= 1) {
    const w = utf8Bytes(chars[i]); if (bytes + w > LIVE_OUTPUT_TAIL_CAP_BYTES) break;
    out = chars[i] + out; bytes += w;
  }
  return { text: out, omittedBytes: total - bytes };
}
function refusal(content: string, trace: Record<string, unknown>): ToolCallOutcome { return { content, failed: true, skipped: false, trace, instructionTouch: false }; }
function stringField(args: unknown, key: string): string | undefined {
  if (typeof args !== 'object' || args === null) return undefined;
  const v = (args as Record<string, unknown>)[key]; return typeof v === 'string' ? v : undefined;
}
function wroteFilesFrom(result: ToolResult): boolean {
  const output = result.output;
  if (typeof output === 'object' && output !== null && !Array.isArray(output)) {
    const changes = (output as Record<string, unknown>).changes;
    return Array.isArray(changes) && changes.length > 0;
  }
  return false;
}

interface NormalisedOutput { content: string; omittedBytes: number; attachments?: SessionTurn['attachments'] }
function normaliseOutput(result: ToolResult, visionCapable: boolean): NormalisedOutput {
  if (!result.ok && typeof result.error === 'string') {
    const b = boundLiveOutput(result.error);
    return { content: b.text, omittedBytes: b.omittedBytes };
  }
  const output = result.output;
  if (output === undefined || output === null) return { content: '', omittedBytes: 0 };
  if (typeof output === 'string') { const b = boundLiveOutput(output); return { content: b.text, omittedBytes: b.omittedBytes }; }
  // Tool-returned media (I2-7): vision routes keep persistable refs; other routes get a labelled text alternative — never silent.
  const parts: unknown[] = Array.isArray(output) ? output : Array.isArray((output as Record<string, unknown>).parts) ? ((output as Record<string, unknown>).parts as unknown[]) : [];
  if (parts.length > 0) {
    const texts: string[] = []; const attachments: NonNullable<SessionTurn['attachments']> = [];
    for (const part of parts) {
      if (typeof part === 'object' && part !== null && (part as Record<string, unknown>).type === 'image') {
        const rec = part as Record<string, unknown>;
        const uploadId = typeof rec.uploadId === 'string' ? rec.uploadId : undefined;
        const mime = typeof rec.mimeType === 'string' ? rec.mimeType : 'image/*';
        if (visionCapable && uploadId !== undefined) attachments.push({ uploadId, mime });
        else texts.push(`[image returned by tool omitted for this route: ${mime}; use screenshot evidence as a labelled Image part on a vision-capable model]`);
      } else if (typeof part === 'string') texts.push(part);
      else texts.push(serialiseStable(part));
    }
    const b = boundLiveOutput(texts.join('\n'));
    const out: NormalisedOutput = { content: b.text, omittedBytes: b.omittedBytes };
    if (attachments.length > 0) out.attachments = attachments;
    return out;
  }
  const b = boundLiveOutput(serialiseStable(output));
  return { content: b.text, omittedBytes: b.omittedBytes };
}

export interface ToolCallRunner {
  readonly waiters: WaiterRegistry;
  beginRun(): void;
  executeToolCall(call: ToolCall, opts: ExecuteToolCallOptions): Promise<ToolCallOutcome>;
  executeRecovered(call: ToolCall, opts: ExecuteToolCallOptions): Promise<ToolCallOutcome>;
  decideApproval(callId: string, outcome: ApprovalWaiterOutcome, reason?: string): boolean;
  resolveApprovalElsewhere(callId: string): boolean;
  dropApproval(callId: string): boolean;
  stopWaiters(): number;
  /** Pending ask_question snapshot (copy), or null when none is waiting. */
  pendingQuestion(): PendingQuestion | null;
  answerQuestion(callId: string, answer: QuestionAnswerInput): boolean;
  skipQuestion(callId: string): boolean;
}

export function createToolCallRunner(deps: ToolRunnerDeps): ToolCallRunner {
  const waiters = new WaiterRegistry();
  const seenCallIds = new Set<string>();
  const identicalCounts = new Map<string, number>();
  const now = deps.now ?? Date.now;
  const scheduleTimeout = deps.scheduleTimeout ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const cancelTimeout = deps.cancelTimeout ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  // Pending ask_question snapshot (coordinator state); waiters live in questions.ts.
  let pending: PendingQuestion | null = null;
  const copyPending = (): PendingQuestion | null => pending === null ? null : { ...pending, options: pending.options.map((o) => ({ ...o })) };
  function setPending(next: PendingQuestion | null): void { pending = next; try { deps.onPendingQuestion?.(copyPending()); } catch { /* subscriber isolated */ } }
  const questionWaiters = new QuestionWaiterRegistry(scheduleTimeout, cancelTimeout);
  questionWaiters.onSettle = (callId) => { if (pending !== null && pending.callId === callId) setPending(null); };

  async function executeFlow(call: ToolCall, opts: ExecuteToolCallOptions, recovered: boolean): Promise<ToolCallOutcome> {
    if (utf8Bytes(call.arguments) > TOOL_ARGUMENT_CAP_BYTES) return refusal(ARGUMENT_CAP_REFUSAL, { state: 'refused', refusal: 'argument-cap' });
    let parsed: unknown;
    try { parsed = JSON.parse(call.arguments) as unknown; }
    catch { return refusal(ARGUMENT_PARSE_REFUSAL, { state: 'refused', refusal: 'argument-parse' }); }
    if (!recovered) {
      if (seenCallIds.has(call.id)) return refusal(DUPLICATE_ID_REFUSAL, { state: 'refused', refusal: 'duplicate-id' });
      const key = `${call.name}\0${await sha256Hex(serialiseStable(parsed))}`;
      const count = identicalCounts.get(key) ?? 0;
      if (count >= IDENTICAL_PREPARE_LIMIT) return refusal(DOOM_LOOP_REFUSAL, { state: 'refused', refusal: 'doom-loop' });
      identicalCounts.set(key, count + 1);
      seenCallIds.add(call.id);
    }
    // Live rows: per-call callback wins over runner-level sink; throwing subscribers never break the flow.
    const liveSink = opts.onLiveTool ?? deps.onLiveTool; const sanitisedArgs = sanitiseLiveToolArgs(parsed);
    const emitLive = (phase: LiveToolEvent['phase'], output?: string): void => {
      if (liveSink === undefined) return;
      try { liveSink({ callId: call.id, name: call.name, args: sanitisedArgs, phase, ...(output !== undefined ? { output } : {}) }); } catch { /* subscriber isolated */ }
    };
    // ask_question is session-handled (C-47): intercept BEFORE host prepare/dispatch (Rust refuses direct calls named).
    if (call.name === ASK_QUESTION_TOOL) {
      const spec = normaliseQuestionArgs(parsed);
      if (spec === null) return refusal(QUESTION_INVALID_REFUSAL, { state: 'refused', refusal: 'question-invalid' });
      const questionPending: PendingQuestion = { callId: call.id, question: spec.question, options: spec.options, multiSelect: spec.multiSelect, timeoutMs: spec.timeoutMs, blocking: true, allowOther: spec.allowOther, deadlineMs: spec.timeoutMs !== null ? now() + spec.timeoutMs : null };
      emitLive('prepared'); setPending(questionPending); emitLive('running');
      const resolution = await questionWaiters.register(call.id, opts.signal, spec.timeoutMs);
      if (resolution.kind === 'answered') {
        const content = questionAnswerContent(questionPending, resolution.answer);
        if (opts.onLiveOutput) opts.onLiveOutput(content);
        emitLive('settled', content);
        return { content, failed: false, skipped: false, trace: { state: 'completed', tool: ASK_QUESTION_TOOL, outcome: 'answered' }, instructionTouch: false };
      }
      emitLive('settled', TOOL_SKIPPED);
      return { content: TOOL_SKIPPED, failed: false, skipped: true, trace: { state: 'skipped', tool: ASK_QUESTION_TOOL, outcome: 'skip', origin: resolution.origin }, instructionTouch: false };
    }
    let prepared: PrepareResult;
    try { prepared = await deps.ports.prepare(call.id, call.name, parsed); }
    catch (error) { return refusal(error instanceof Error ? error.message : 'Tool preparation failed.', { state: 'refused', refusal: 'prepare-failed' }); }
    emitLive('prepared');
    const trace: Record<string, unknown> = { ticketId: prepared.ticketId, kind: prepared.kind, requirement: prepared.requirement };
    let decision: Decision | undefined; let declineReason: string | undefined;
    if (prepared.needsApproval) {
      const rec = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as Record<string, unknown>;
      const prompt = buildApprovalPrompt({
        tool: prepared.tool, kind: prepared.kind,
        path: stringField(parsed, 'path'), program: stringField(parsed, 'program'),
        argsPrefix: Array.isArray(rec.args) ? (rec.args as string[]) : undefined,
      });
      // Durability BEFORE the ask: failed strict write blocks execute.
      try {
        await deps.persistPending({ callId: call.id, directory: deps.directory, tool: prepared.tool, kind: prepared.kind, prompt: prompt.prompt, detail: prompt.detail });
      } catch (error) {
        const content = error instanceof Error ? error.message : 'Saving the approval failed.';
        emitLive('settled', content);
        return refusal(content, { ...trace, state: 'refused', refusal: 'approval-persist-failed' });
      }
      const resolution = await waiters.register(call.id, opts.originTurnId, opts.signal);
      trace.approvalOrigin = resolution.origin;
      if (resolution.outcome === 'approve-once') decision = 'once';
      else if (resolution.outcome === 'scoped-grant') decision = 'always';
      else if (resolution.outcome === 'decline-with-reason') { decision = 'decline'; declineReason = resolution.reason; }
      else {
        await deps.clearPersisted().catch(() => undefined);
        emitLive('settled', TOOL_SKIPPED);
        return { content: TOOL_SKIPPED, failed: false, skipped: true, trace: { ...trace, state: 'skipped', outcome: resolution.outcome }, instructionTouch: false };
      }
    }
    emitLive('running');
    let result: ToolResult;
    try { result = await deps.ports.execute(prepared.ticketId, decision, declineReason); }
    catch (error) {
      await deps.clearPersisted().catch(() => undefined);
      const content = error instanceof Error ? error.message : 'Tool execution failed.';
      emitLive('settled', content);
      return refusal(content, { ...trace, state: 'refused', refusal: 'execute-failed' });
    }
    await deps.clearPersisted().catch(() => undefined);
    const normalised = normaliseOutput(result, opts.visionCapable ?? false);
    if (opts.onLiveOutput) opts.onLiveOutput(normalised.content);
    const outcome: ToolCallOutcome = {
      content: normalised.content, failed: !result.ok, skipped: false,
      trace: { ...trace, state: result.ok ? 'completed' : 'failed', outcome: result.trace.outcome, ...(normalised.omittedBytes > 0 ? { omittedBytes: normalised.omittedBytes } : {}) },
      instructionTouch: isInstructionRefreshingTouch(call.name, result.ok, wroteFilesFrom(result)),
    };
    if (normalised.attachments !== undefined) outcome.attachments = normalised.attachments;
    emitLive('settled', normalised.content);
    return outcome;
  }

  return {
    waiters,
    beginRun(): void {
      seenCallIds.clear(); identicalCounts.clear();
      questionWaiters.stopAll();
      if (pending !== null) setPending(null);
    },
    executeToolCall(call, opts) { return executeFlow(call, opts, false); },
    async executeRecovered(call, opts) {
      // Marker cleared BEFORE the fresh ticket is consumed; re-ask still applies.
      await deps.clearPersisted().catch(() => undefined);
      seenCallIds.delete(call.id);
      return executeFlow(call, opts, true);
    },
    decideApproval(callId, outcome, reason) { return waiters.decide(callId, outcome, reason); },
    resolveApprovalElsewhere(callId) { return waiters.resolveElsewhere(callId); },
    dropApproval(callId) { return waiters.drop(callId); },
    stopWaiters() { return waiters.stopAll() + questionWaiters.stopAll(); },
    pendingQuestion() { return copyPending(); },
    answerQuestion(callId, answer) { return questionWaiters.answer(callId, answer); },
    skipQuestion(callId) { return questionWaiters.skip(callId); },
  };
}
