// Round loop (D5, eng-04 TS halves): abort re-checked after every enumerated await (synthesis return, transport return, each tool prepare->execute; context fetch is send.ts), caps 24 rounds/320 calls reset only on Continue via a new Rust run (fresh locals per send), Steer>Mailbox at step boundaries, deliveryPhase flips at terminal answers, synthesis attempt marked+strict before its call, sole STR-3 overflow retry as new logical request (≤1/user turn, generation-gated), job-notice client half S2-9..S2-11 (registry F18). Settled-before-release: each awaited execute settles into a turn before return releases the run slot.
import type { CodingModel } from '../../../bridge/shapes/catalog.ts';
import type { AgentMode } from '../../../bridge/shapes/run.ts';
import type { ToolCall } from '../../../bridge/shapes/session.ts';
import { deferAllQueuedPromptsToNextTurn, queuedPromptsOf, takeNextCurrentQueuedPrompt, type SessionTurn, type TaskRecord } from '../../record/schema.ts';
import { CALL_LIMIT, LATEST_STEP_TOO_LARGE, MAX_ROUNDS, type EffectiveBudgets } from '../../window/limits.ts';
import { budgetStatus, groupTurns, turnWireBytes, windowPhaseDecision } from '../../window/measure.ts';
import { pruneTurns } from '../../window/prune.ts';
import { buildDeterministicCheckpoint, isCheckpointThroughValid } from '../../window/checkpoint.ts';
import { projectWindow } from '../../window/project.ts';
import { applySynthesis, buildSynthesisEvidence, buildSynthesisRequest, isSynthesisDue, markSynthesisAttempt, validateSynthesisCandidate } from '../../window/synthesize.ts';
import { appendModeGuidance, BUDGET_EXHAUSTED, clipPlanText, decideInstructionApplication, detectPlanMarker, MAX_ROUNDS_CONTINUE, MODE_GUIDANCE_VERSION, type InstructionSnapshot } from '../policy/guidance.ts';
import { isContextOverflowError, type AccountReply, type AccountTurnSpec } from './accountTurn.ts';
import type { OnLiveTool, ToolCallOutcome } from '../tools/toolCalls.ts';
import { executeReadSegment, planSegments } from '../tools/parallelReads.ts';

export type RoundStopReason = 'done' | 'max-rounds' | 'call-limit' | 'stopped' | 'error' | 'latest-step-too-large' | 'job-wake-budget';
/** S2-9 mailbox notice (client half; registry wiring is F18/S2-13). */
export interface JobNotice { jobId: string; label?: string; text: string }
export interface JobSource { drain(): JobNotice[]; stillRunning(): boolean; waitCycle(signal: AbortSignal): Promise<void> }
export const JOB_WAKE_BUDGET = 3;

export interface RoundDeps {
  signal: AbortSignal; mode: AgentMode; model: CodingModel; budgets: EffectiveBudgets;
  transport(input: { spec: AccountTurnSpec; signal: AbortSignal; onDelta?: (chunk: string) => void }): Promise<AccountReply>;
  executeToolCall(call: ToolCall, opts: { signal: AbortSignal; originTurnId: string; visionCapable?: boolean; onLiveOutput?: (text: string) => void; onLiveTool?: OnLiveTool }): Promise<ToolCallOutcome>;
  persist(task: TaskRecord, tier: 'strict' | 'coalesced'): Promise<void>;
  projectContextText?: string | null; instructions?: InstructionSnapshot | null;
  refreshInstructions?: () => Promise<InstructionSnapshot | null>;
  backendAcceptsInstructionReplacement?: boolean;
  synthesize?: (input: { content: string; model: CodingModel; signal: AbortSignal }) => Promise<{ text: string; toolCallCount: number }>;
  jobSource?: JobSource; onDelta?: (chunk: string) => void; onLiveOutput?: (callId: string, text: string) => void; onLiveTool?: OnLiveTool;
  now?: () => number; newId?: () => string;
}
export interface RoundResult { task: TaskRecord; stopReason: RoundStopReason; errorMessage?: string; rounds: number; callsMade: number; overflowRetried: boolean; ledgerDelta: { wireBytesIn: number; wireBytesOut: number; buckets: Record<string, number> } }

let fallbackId = 0;
function defaultId(): string { fallbackId += 1; return `turn-${Date.now()}-${fallbackId}`; }
function errorMessage(error: unknown): string {
  return error instanceof Error && error.message !== '' ? error.message.slice(0, 2048) : 'The request failed. Try again.';
}
/** Largest valid archive boundary leaving the latest group in the tail. */
export function archiveThroughFor(turns: readonly SessionTurn[]): number {
  const groups = groupTurns(turns);
  if (groups.length < 2) return 0;
  let through = groups[groups.length - 2].endIndex;
  while (through > 0 && !isCheckpointThroughValid(through, turns)) through -= 1;
  return through;
}

export async function runRounds(taskIn: TaskRecord, deps: RoundDeps): Promise<RoundResult> {
  const now = deps.now ?? Date.now; const newId = deps.newId ?? defaultId; const signal = deps.signal;
  let task: TaskRecord = { ...taskIn, turns: [...taskIn.turns] };
  let rounds = 0; let callsMade = 0; let overflowRetried = false; let instructionTouch = false;
  let consecutiveJobWakes = 0; let closeWaited = false; let terminalAwaitingJobs = false;
  let instructionText: string | null = deps.instructions?.framedText ?? null;
  let pendingReplace: InstructionSnapshot | null = null;
  let ledgerIn = 0; let ledgerOut = 0;
  const seenJobIds = new Set<string>();
  for (const t of task.turns) { const jid = (t.trace as Record<string, unknown> | undefined)?.jobId; if (typeof jid === 'string') seenJobIds.add(jid); }
  const persistCoalesced = async (): Promise<void> => { try { await deps.persist(task, 'coalesced'); } catch { /* coalesced never blocks */ } };
  const makeTurn = (turn: SessionTurn): SessionTurn => ({ ...turn, id: turn.id ?? newId(), startedAtMs: turn.startedAtMs ?? now(), finishedAtMs: now() });
  const finish = (stopReason: RoundStopReason, errorMessageText?: string): RoundResult => {
    const result: RoundResult = { task, stopReason, rounds, callsMade, overflowRetried, ledgerDelta: { wireBytesIn: ledgerIn, wireBytesOut: ledgerOut, buckets: { requests: rounds } } };
    if (errorMessageText !== undefined) result.errorMessage = errorMessageText;
    return result;
  };

  for (;;) {
    if (signal.aborted) return finish('stopped');
    if (rounds >= MAX_ROUNDS) {
      task = { ...task, turns: [...task.turns, makeTurn({ role: 'assistant', content: MAX_ROUNDS_CONTINUE, trace: { state: 'round-limit' } })] };
      await persistCoalesced();
      return finish('max-rounds');
    }
    if (pendingReplace !== null) { instructionText = pendingReplace.framedText; pendingReplace = null; }
    // Step boundary: Steer claimed before Mailbox (G-51). S2-15: one
    // currentTurn item drains per boundary, FIFO within its class;
    // parked nextTurn items stay for promotion/next turn.
    let genuineUserInput = false;
    const drained = takeNextCurrentQueuedPrompt(task);
    if (drained.item !== null && drained.item.text !== '') {
      task = { ...drained.task, turns: [...task.turns, makeTurn({ role: 'user', content: drained.item.text })] };
      overflowRetried = false; consecutiveJobWakes = 0; genuineUserInput = true;
    }
    let freshJobCount = 0;
    if (deps.jobSource !== undefined) {
      const fresh = deps.jobSource.drain().filter((n) => !seenJobIds.has(n.jobId));
      freshJobCount = fresh.length;
      if (fresh.length > 0) {
        if (consecutiveJobWakes >= JOB_WAKE_BUDGET && !genuineUserInput) return finish('job-wake-budget');
        for (const notice of fresh) {
          seenJobIds.add(notice.jobId);
          task = { ...task, turns: [...task.turns, makeTurn({ role: 'user', content: notice.text, trace: { state: 'job-notice', jobId: notice.jobId, label: notice.label } })] };
        }
        consecutiveJobWakes += 1;
      }
    }
    if (terminalAwaitingJobs && freshJobCount === 0 && !genuineUserInput) return finish('done'); // S2-10 timeout: never kill
    terminalAwaitingJobs = false;
    // Measure -> prune -> checkpoint -> synthesis -> project (D3 order).
    let status = budgetStatus(task.turns, deps.budgets);
    if (status.latestStepTooLarge) {
      task = { ...task, turns: [...task.turns, makeTurn({ role: 'assistant', content: LATEST_STEP_TOO_LARGE, failed: true, trace: { state: 'failed', reason: 'latest-step-too-large' } })] };
      await persistCoalesced();
      return finish('latest-step-too-large');
    }
    let projectionTurns: readonly SessionTurn[] = task.turns;
    if (windowPhaseDecision(status).prune) {
      projectionTurns = pruneTurns(task.turns, { wireBudgetBytes: deps.budgets.wireBytes, currentWireBytes: status.wireBytes }).turns;
      status = budgetStatus(projectionTurns, deps.budgets);
    }
    const through = archiveThroughFor(projectionTurns);
    if (status.overSoftTrigger && through > 0) {
      const built = buildDeterministicCheckpoint(projectionTurns, through, { wireBudgetBytes: deps.budgets.wireBytes });
      const prev = task.checkpoint;
      task = { ...task, checkpoint: { ...built, ...(prev?.synthesisAttemptThrough !== undefined ? { synthesisAttemptThrough: prev.synthesisAttemptThrough } : {}), ...(prev?.synthesis !== undefined && prev.synthesis.through >= built.through ? { synthesis: prev.synthesis } : {}) } };
    }
    // Synthesis (D4): attempt marked + strict-persisted BEFORE the call.
    if (deps.synthesize !== undefined && task.checkpoint !== undefined && isSynthesisDue(task.checkpoint, through, status.wireBytes, { atSafeBoundary: true, profile: 'account' })) {
      const checkpointBefore = task.checkpoint;
      task = { ...task, checkpoint: markSynthesisAttempt(checkpointBefore, through) };
      let strictFailed = false;
      try { await deps.persist(task, 'strict'); } catch { strictFailed = true; }
      if (signal.aborted) return finish('stopped'); // abort checkpoint (2)
      if (!strictFailed) {
        const evidence = buildSynthesisEvidence(task.turns, checkpointBefore.synthesis?.through ?? checkpointBefore.synthesisAttemptThrough ?? 0, status.wireBytes);
        const request = buildSynthesisRequest({ previousSynthesisText: checkpointBefore.synthesis?.text, evidenceText: evidence.text });
        let spanBytes = 0;
        const spanStart = checkpointBefore.synthesis?.through ?? checkpointBefore.synthesisAttemptThrough ?? 0;
        for (let i = Math.min(spanStart, through); i < through; i += 1) spanBytes += turnWireBytes(task.turns[i]);
        try {
          const reply = await deps.synthesize({ content: request.content, model: deps.model, signal });
          if (signal.aborted) return finish('stopped'); // abort checkpoint (2) after await
          const acceptance = validateSynthesisCandidate(
            { text: reply.text, toolCallCount: reply.toolCallCount, through, generation: checkpointBefore.generation },
            { framedBytes: request.framedBytes, replacedSpanBytes: spanBytes, currentThrough: through, currentGeneration: checkpointBefore.generation });
          if (acceptance.accepted) {
            task = { ...task, checkpoint: applySynthesis(task.checkpoint, { text: reply.text, toolCallCount: 0, through, generation: checkpointBefore.generation }) };
            await persistCoalesced();
          }
        } catch { /* failure falls back silently to deterministic checkpoint */ }
        if (signal.aborted) return finish('stopped');
      }
    }
    const projected = projectWindow(projectionTurns, { checkpoint: task.checkpoint, wireBudgetBytes: deps.budgets.wireBytes });
    const specTurns = appendModeGuidance(projected.turns, deps.mode);
    // Instruction refresh at round boundaries only (P8-2); applies next round.
    if (instructionTouch && deps.refreshInstructions !== undefined) {
      instructionTouch = false;
      try {
        const next = await deps.refreshInstructions();
        if (signal.aborted) return finish('stopped');
        if (next !== null) {
          const application = decideInstructionApplication(deps.instructions ?? null, next, deps.backendAcceptsInstructionReplacement ?? false);
          if (application.kind === 'replace') pendingReplace = application.snapshot;
          else if (application.kind === 'framed-delta') {
            task = { ...task, turns: [...task.turns, makeTurn({ role: 'user', content: application.deltaText, trace: { state: 'instruction-delta' } })] };
            pendingReplace = application.snapshot;
            await persistCoalesced();
          }
          deps.instructions = application.snapshot;
        }
      } catch { /* refresh failure keeps the run snapshot */ }
      if (signal.aborted) return finish('stopped');
    }
    const spec: AccountTurnSpec = { model: deps.model, turns: specTurns, projectContextText: deps.projectContextText ?? null, instructionText };
    rounds += 1; ledgerIn += status.wireBytes;
    let reply: AccountReply | undefined; let transportError: unknown;
    try { reply = await deps.transport({ spec, signal, onDelta: deps.onDelta }); } catch (error) { transportError = error; }
    if (signal.aborted) return finish('stopped'); // abort checkpoint (3)
    if (transportError !== undefined && reply === undefined) {
      // STR-3 sole exception: one overflow retry as a NEW logical request, generation-advance gated.
      let retried = false;
      if (isContextOverflowError(transportError) && !overflowRetried && through > 0) {
        const genBefore = task.checkpoint?.generation ?? task.checkpoint?.through ?? 0;
        const rebuilt = buildDeterministicCheckpoint(task.turns, through, { wireBudgetBytes: deps.budgets.wireBytes, generation: (task.checkpoint?.generation ?? 0) + 1 });
        if ((rebuilt.generation ?? through) !== genBefore) {
          overflowRetried = true;
          const prev = task.checkpoint;
          task = { ...task, checkpoint: { ...rebuilt, ...(prev?.synthesis !== undefined ? { synthesis: prev.synthesis } : {}) } };
          await persistCoalesced();
          const retryProjected = projectWindow(task.turns, { checkpoint: task.checkpoint, wireBudgetBytes: deps.budgets.wireBytes });
          try { reply = await deps.transport({ spec: { ...spec, turns: appendModeGuidance(retryProjected.turns, deps.mode) }, signal, onDelta: deps.onDelta }); retried = true; }
          catch (retryError) { transportError = retryError; }
          if (signal.aborted) return finish('stopped');
        }
      }
      if (!retried || reply === undefined) {
        const message = errorMessage(transportError);
        task = { ...task, turns: [...task.turns, makeTurn({ role: 'assistant', content: message, failed: true, trace: { state: 'failed' } })] };
        await persistCoalesced();
        return finish('error', message);
      }
    }
    if (reply === undefined) return finish('error', 'The request failed. Try again.');
    ledgerOut += reply.diagnostics.bytes;
    const marker = detectPlanMarker(reply.text, deps.mode);
    const replyTurn = makeTurn({
      role: 'assistant', content: marker.text,
      ...(reply.calls.length > 0 ? { calls: reply.calls } : {}),
      ...(reply.servedModel !== undefined ? { servedModel: reply.servedModel } : {}),
      ...(reply.fallbackFrom !== undefined ? { fallbackFrom: reply.fallbackFrom } : {}),
      ...(reply.reasoning !== undefined ? { reasoning: reply.reasoning } : {}),
    });
    task = { ...task, turns: [...task.turns, replyTurn] };
    if (marker.detected) task = { ...task, plan: { text: clipPlanText(marker.text), through: task.turns.length - 1, version: MODE_GUIDANCE_VERSION } };
    await persistCoalesced();
    if (reply.calls.length === 0) {
      // Terminal answer: pending completions flip to nextTurn (G-51), not drained.
      if (queuedPromptsOf(task).some((item) => item.deliveryPhase === 'currentTurn')) {
        task = deferAllQueuedPromptsToNextTurn(task);
        await persistCoalesced();
      }
      if (deps.jobSource?.stillRunning() && !closeWaited) { // S2-10: exactly one bounded wait cycle
        closeWaited = true; terminalAwaitingJobs = true;
        try { await deps.jobSource.waitCycle(signal); } catch { /* timeout returns current state */ }
        if (signal.aborted) return finish('stopped');
        continue;
      }
      return finish('done');
    }
    // S2-14 (opt-in per batch by this loop): read segments of >1 call
    // that fit the call budget overlap (cap 4) and settle in ticket
    // order; barriers and every other call keep the serial loop below
    // byte-identical (including its call-limit refusal shape).
    for (const segment of planSegments(reply.calls)) {
      const segmentCalls = segment.type === 'reads' ? segment.calls : [segment.call];
      if (segment.type === 'reads' && segment.calls.length > 1 && callsMade + segment.calls.length <= CALL_LIMIT) {
        const outcomes = await executeReadSegment(segment.calls, async (call) => deps.executeToolCall(call, {
          signal, originTurnId: replyTurn.id as string,
          visionCapable: deps.model.inputModalities?.includes('image') ?? false,
          onLiveOutput: deps.onLiveOutput ? (text) => deps.onLiveOutput?.(call.id, text) : undefined,
          onLiveTool: deps.onLiveTool,
        }), { signal });
        for (let i = 0; i < segment.calls.length; i += 1) {
          const call = segment.calls[i];
          const outcome = outcomes[i];
          callsMade += 1;
          if (outcome.instructionTouch) instructionTouch = true;
          const toolTurn: SessionTurn = { role: 'tool', toolId: call.id, content: outcome.content, ...(outcome.failed ? { failed: true } : {}), trace: outcome.trace, ...(outcome.attachments !== undefined ? { attachments: outcome.attachments } : {}) };
          task = { ...task, turns: [...task.turns, makeTurn(toolTurn)] };
          await persistCoalesced();
        }
        if (signal.aborted) return finish('stopped'); // abort checkpoint (4) after await
        continue;
      }
      for (const call of segmentCalls) {
        if (signal.aborted) return finish('stopped');
        if (callsMade >= CALL_LIMIT) {
          task = { ...task, turns: [...task.turns, makeTurn({ role: 'assistant', content: BUDGET_EXHAUSTED, trace: { state: 'call-limit' } })] };
          await persistCoalesced();
          return finish('call-limit');
        }
        callsMade += 1;
        const outcome = await deps.executeToolCall(call, {
          signal, originTurnId: replyTurn.id as string,
          visionCapable: deps.model.inputModalities?.includes('image') ?? false,
          onLiveOutput: deps.onLiveOutput ? (text) => deps.onLiveOutput?.(call.id, text) : undefined,
          onLiveTool: deps.onLiveTool,
        });
        if (outcome.instructionTouch) instructionTouch = true;
        const toolTurn: SessionTurn = { role: 'tool', toolId: call.id, content: outcome.content, ...(outcome.failed ? { failed: true } : {}), trace: outcome.trace, ...(outcome.attachments !== undefined ? { attachments: outcome.attachments } : {}) };
        task = { ...task, turns: [...task.turns, makeTurn(toolTurn)] };
        await persistCoalesced();
        if (signal.aborted) return finish('stopped'); // abort checkpoint (4) after await
      }
    }
  }
}
