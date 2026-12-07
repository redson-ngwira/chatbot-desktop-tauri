// Send lifecycle (D5, HST-1…HST-3, G-73/G-75): guards (readiness awaited, model-ready, prompt budget, modality re-gate at send, single active run) -> begin_run -> project context once (rejection proceeds context-less + notice + trace flag) -> header snapshot on begin -> recovery (marker cleared before fresh ticket, re-ask) -> append user turn strict -> rounds -> finally settle tail/clear pending/end_run once. stop(): first drains (abort+waiter skip), repeat forces, never double-endRun. Healed id persists only here. Readiness SET only by useTaskSession bootstrap.
import { codeBeginRun, codeEndRun, codeExecuteTool, codePrepareTool } from '../../../bridge/ports/runs.ts';
import { codeProjectContext as fetchProjectContextPort } from '../../../bridge/ports/proposals.ts';
import type { CodingModel } from '../../../bridge/shapes/catalog.ts';
import type { AgentMode, BeginRunResult, Decision, Permissions } from '../../../bridge/shapes/run.ts';
import { accumulateLedger, enabledInstructionCandidates, applyInstructionRefresh, permissionsOf, type SessionTurn, type TaskRecord } from '../../record/schema.ts';
import { readinessFailureFor, type ReadinessState } from '../../../store/readiness.ts';
import type { CoalescingWriter, ScopeRef } from '../../store/coalescingWriter.ts';
import { deriveEffectiveBudgets, type EffectiveBudgets } from '../../window/limits.ts';
import { utf8Bytes } from '../../window/measure.ts';
import { buildInstructionSnapshot, computePromptVersionDigest, MODE_GUIDANCE_VERSION, RUN_BUSY_REFUSAL, sha256Hex, type InstructionSnapshot } from '../policy/guidance.ts';
import { resolveCodingModel } from '../../catalog/resolveModel.ts';
import { canAcceptAttachments, modalityHashInput } from '../../catalog/modalityGate.ts';
import { windowFactsForModel, type AccountCatalog } from '../../catalog/accountCatalog.ts';
import { RECOVERABLE_APPROVAL_TOOLS, SETTLE_MARKER_STARTED, settleInterruptedTail } from '../../record/repair.ts';
import { runAccountTurnOnce, runCodeSynthesis, type AccountTransport } from './accountTurn.ts';
import { createToolCallRunner, type LiveToolEvent, type OnLiveTool, type OnPendingQuestion, type PendingQuestion, type QuestionAnswerInput, type ToolCallRunner, type ToolPorts } from '../tools/toolCalls.ts';
export type { LiveToolEvent, OnLiveTool, OnPendingQuestion, PendingQuestion, QuestionAnswerInput };
import { runRounds } from './rounds.ts';
import { wrapToolPortsWithCheckpoints, type CheckpointHook } from '../tools/checkpoints.ts';
import { foldSkillsIntoChainDigest, renderSkillsCatalogue, skillsCatalogueDigest } from '../../catalog/skillsCatalog.ts';
import type { ExtendedProjectContext } from '../../../bridge/shapes/extensions.ts';

export interface SendPorts {
  beginRun(args: { account: string; root: string; mode: AgentMode; permissions?: Permissions }): Promise<BeginRunResult>;
  endRun(runId: string): Promise<unknown>;
  projectContext(root: string): Promise<ExtendedProjectContext>;
  toolPorts: ToolPorts;
}
export const defaultSendPorts: SendPorts = {
  beginRun: (args) => codeBeginRun(args),
  endRun: (runId) => codeEndRun({ runId }),
  projectContext: (root) => fetchProjectContextPort({ root }),
  toolPorts: {
    prepare: (id, name, args) => codePrepareTool({ id, name, arguments: args }),
    execute: (ticketId, decision?: Decision, declineReason?: string) => codeExecuteTool({ ticketId, decision, declineReason }),
  },
};

export interface SendDeps {
  writer: CoalescingWriter; scope: ScopeRef; catalog: AccountCatalog; ports?: SendPorts;
  getReadiness(): ReadinessState; waitForReady(): Promise<void>;
  snapshotTasks?: () => TaskRecord[];
  locallySelectedId?: string; onNotice?: (message: string) => void;
  onDelta?: (chunk: string) => void; onLiveOutput?: (callId: string, text: string) => void;
  /** Live tool-row events (prepared -> running -> settled); absent = no-op. */
  onLiveTool?: OnLiveTool;
  /** Pending-question changes (`ask_question`); null = cleared. */
  onPendingQuestion?: OnPendingQuestion;
  /** Account transport seam (default: runtime request()); tests inject scripted sources. */
  transport?: AccountTransport;
  /** Internal checkpoint hooks composed around the tool ports (P8-8); absent/empty = pass-through. */
  checkpointHooks?: readonly CheckpointHook[];
  now?: () => number; newId?: () => string; synthesiseEnabled?: boolean;
}
export interface SendInput { task: TaskRecord; text: string; mode: AgentMode; root: string; accountId: string; permissions?: Permissions; attachments?: SessionTurn['attachments'] }
export interface SendResult { task: TaskRecord; ok: boolean; errorMessage?: string; runId?: string; stopReason?: string; effectiveModelId?: string }
export interface TaskRunCoordinator {
  send(input: SendInput): Promise<SendResult>;
  stop(): void;
  decideApproval(callId: string, outcome: import('../../../bridge/approval.ts').ApprovalWaiterOutcome, reason?: string): boolean;
  dropApproval(callId: string): boolean;
  resolveApprovalElsewhere(callId: string): boolean;
  /** Pending ask_question snapshot (copy), or null when none waits. */
  pendingQuestion(): PendingQuestion | null;
  answerQuestion(callId: string, answer: QuestionAnswerInput): boolean;
  skipQuestion(callId: string): boolean;
  readonly runner: ToolCallRunner; readonly running: boolean;
}

function errorText(error: unknown): string {
  if (error instanceof Error && error.message !== '') return error.message.slice(0, 2048);
  if (typeof error === 'string' && error !== '') return error.slice(0, 2048);
  return readinessFailureFor('unknown').message;
}

export function createTaskRunCoordinator(deps: SendDeps): TaskRunCoordinator {
  const ports = deps.ports ?? defaultSendPorts;
  const now = deps.now ?? Date.now;
  let activeController: AbortController | null = null;
  let stopRequested = false; let endRunCalled = false; let activeRunId: string | null = null;
  const holder: { task: TaskRecord | null; tasks: TaskRecord[]; activeId: string | null } = { task: null, tasks: [], activeId: null };
  const snapshotOf = (): { activeId: string | null; tasks: TaskRecord[] } => ({ activeId: holder.activeId, tasks: holder.tasks });
  const replaceTask = (task: TaskRecord): void => {
    holder.task = task;
    holder.tasks = holder.tasks.some((t) => t.id === task.id) ? holder.tasks.map((t) => (t.id === task.id ? task : t)) : [...holder.tasks, task];
  };
  const runner = createToolCallRunner({
    // Checkpoint seam (P8-8): hooks run inside the ticketed path —
    // block short-circuits the inner execute, addContext appends quoted.
    ports: wrapToolPortsWithCheckpoints(ports.toolPorts, deps.checkpointHooks ?? []),
    directory: deps.scope.root,
    onLiveTool: deps.onLiveTool,
    onPendingQuestion: deps.onPendingQuestion,
    now,
    persistPending: async (approval) => {
      if (holder.task === null) throw new Error('No active task for approval staging.');
      replaceTask({ ...holder.task, pendingApproval: approval });
      await deps.writer.save(deps.scope, snapshotOf(), 'strict');
    },
    clearPersisted: async () => {
      if (holder.task === null || holder.task.pendingApproval === undefined) return;
      const { pendingApproval: _drop, ...rest } = holder.task;
      replaceTask(rest as TaskRecord);
      await deps.writer.save(deps.scope, snapshotOf(), 'coalesced').catch(() => undefined);
    },
  });
  async function persist(task: TaskRecord, tier: 'strict' | 'coalesced'): Promise<void> {
    replaceTask(task);
    await deps.writer.save(deps.scope, snapshotOf(), tier);
  }

  const coordinator: TaskRunCoordinator = {
    runner,
    get running(): boolean { return activeController !== null; },
    stop(): void {
      if (activeController === null) return;
      stopRequested = true; // first drains; repeat forces (waiter skip + abort again, endRun stays once)
      runner.stopWaiters();
      activeController.abort();
    },
    decideApproval(callId, outcome, reason) { return runner.decideApproval(callId, outcome, reason); },
    dropApproval(callId) { return runner.dropApproval(callId); },
    resolveApprovalElsewhere(callId) { return runner.resolveApprovalElsewhere(callId); },
    pendingQuestion() { return runner.pendingQuestion(); },
    answerQuestion(callId, answer) { return runner.answerQuestion(callId, answer); },
    skipQuestion(callId) { return runner.skipQuestion(callId); },

    async send(input: SendInput): Promise<SendResult> {
      const original = input.task;
      if (activeController !== null) return { task: original, ok: false, errorMessage: RUN_BUSY_REFUSAL };
      if (deps.getReadiness().status === 'pending') await deps.waitForReady();
      if (deps.getReadiness().status !== 'ready') return { task: original, ok: false, errorMessage: deps.getReadiness().error?.message ?? 'Code session is not ready.' };
      const catalog = deps.catalog.getCatalog();
      const resolved = resolveCodingModel(catalog, input.task.modelId, { profile: 'account', accountDefaultId: catalog?.defaultModelId, locallySelectedId: deps.locallySelectedId });
      if (resolved.effectiveId === null || resolved.effective === undefined) {
        const message = resolved.notice ?? 'No tool-capable model is available.';
        deps.onNotice?.(message);
        return { task: original, ok: false, errorMessage: message };
      }
      const model: CodingModel = resolved.effective;
      if (model.tools === false) {
        const message = 'The selected model does not support tools, so coding runs cannot start.';
        deps.onNotice?.(message);
        return { task: original, ok: false, errorMessage: message };
      }
      const facts = windowFactsForModel(model) ?? {};
      const budgets: EffectiveBudgets = deriveEffectiveBudgets(facts, { sourceBytes: 0, directoryBytes: utf8Bytes(input.root) });
      if (utf8Bytes(input.text) > budgets.promptBytes) return { task: original, ok: false, errorMessage: 'This message is too large for the selected model. Shorten it or choose a larger model.' };
      const gateAtts = (input.attachments ?? []).map((a) => ({ mime: a.mime, uploadId: a.uploadId, derivedText: a.derivedText }));
      if (gateAtts.length > 0) {
        const verdict = canAcceptAttachments(model, gateAtts);
        if (verdict.outcome === 'blocked') {
          const message = verdict.reasons.map((r) => r.reason).join(' ');
          deps.onNotice?.(message);
          return { task: original, ok: false, errorMessage: message };
        }
        if (verdict.outcome === 'convert' && verdict.convert.some((c) => gateAtts[c.index]?.derivedText === undefined)) {
          const message = 'A PDF needs derived text before it can be sent to this model, and none is available yet.';
          deps.onNotice?.(message);
          return { task: original, ok: false, errorMessage: message };
        }
      }
      if (resolved.notice !== undefined) deps.onNotice?.(resolved.notice);
      holder.tasks = deps.snapshotTasks !== undefined ? deps.snapshotTasks().map((t) => (t.id === original.id ? original : t)) : [original];
      if (!holder.tasks.some((t) => t.id === original.id)) holder.tasks = [...holder.tasks, original];
      holder.activeId = original.id;
      holder.task = original;
      replaceTask(original);

      const controller = new AbortController();
      activeController = controller; stopRequested = false; endRunCalled = false; activeRunId = null;
      const signal = controller.signal;
      let began = false;
      let task: TaskRecord = { ...original };
      if (resolved.savedUnavailable && resolved.effectiveId !== null) task = { ...task, modelId: resolved.effectiveId }; // healed id persists only on send
      try {
        let run: BeginRunResult;
        try {
          run = await ports.beginRun({ account: input.accountId, root: input.root, mode: input.mode, permissions: input.permissions ?? permissionsOf(input.task) });
        } catch (error) {
          return { task: original, ok: false, errorMessage: errorText(error) }; // G-73a: no user turn appended
        }
        activeRunId = run.runId; began = true;
        runner.beginRun();
        let context: ExtendedProjectContext | null = null; let contextUnavailable = false;
        try { context = await ports.projectContext(input.root); }
        catch {
          contextUnavailable = true; // G-73b: proceed context-less, never abort send
          deps.onNotice?.('Project context is unavailable for this run; continuing without it.');
        }
        if (signal.aborted) return { task, ok: false, errorMessage: 'Request cancelled.', runId: run.runId, stopReason: 'stopped' }; // abort checkpoint (1)
        // P8-9: disabled instruction sources leave the refresh set entirely
        // (snapshot, chain digest and framed text); their digest is frozen
        // in the enable record until re-enabled, then re-digested below.
        const enabledSources = (sources: ExtendedProjectContext['sources']): ExtendedProjectContext['sources'] =>
          enabledInstructionCandidates(task, sources);
        const instructions: InstructionSnapshot | null = context === null ? null : await buildInstructionSnapshot(enabledSources(context.sources).map((s) => ({ path: s.path, text: s.text })));
        if (instructions !== null) {
          const digests: { path: string; digest: string }[] = [];
          for (const file of instructions.files) digests.push({ path: file.path, digest: await sha256Hex(file.bytes) });
          task = applyInstructionRefresh(task, digests).task;
        }
        // Skills catalogue (P8-7, F17 wiring): rendered once per send from
        // the extended project context when the host advertises the field;
        // policy/budget omission happens inside the consumer. The digest
        // folds into the chain digest so membership/policy changes move
        // the prompt-version digest exactly like instruction changes.
        const skills = context?.skills;
        const skillsRender = skills === undefined ? null : renderSkillsCatalogue(skills);
        const chainDigest = skills === undefined
          ? (instructions?.chainDigest ?? null)
          : await foldSkillsIntoChainDigest(instructions?.chainDigest ?? null, await skillsCatalogueDigest(skills));
        const snapshot = {
          effectiveModelId: model.id,
          ...(facts.contextWindow !== undefined ? { contextWindow: facts.contextWindow } : {}),
          ...(facts.codingInputTokens !== undefined ? { codingInputTokens: facts.codingInputTokens } : {}),
          modalityHash: await sha256Hex(modalityHashInput(model)),
          promptVersionDigest: await computePromptVersionDigest(MODE_GUIDANCE_VERSION, chainDigest),
          wireBytes: budgets.wireBytes, promptBytes: budgets.promptBytes, maxEntries: budgets.maxEntries,
          capturedAtMs: now(), ...(contextUnavailable ? { projectContext: 'unavailable' } : {}),
        };
        task = { ...task, headerSnapshot: snapshot };
        replaceTask(task);
        // Recovery: marker cleared before fresh ticket consumed; re-ask applies.
        if (task.pendingApproval !== undefined) {
          const callId = task.pendingApproval.callId;
          let call: { id: string; name: string; arguments: string } | undefined;
          let originId: string | undefined;
          for (let i = task.turns.length - 1; i >= 0 && call === undefined; i -= 1) {
            const found = task.turns[i].calls?.find((c) => c.id === callId);
            if (found !== undefined) { call = found; originId = task.turns[i].id; }
          }
          const { pendingApproval: _drop, ...rest } = task;
          task = rest as TaskRecord;
          if (call !== undefined && RECOVERABLE_APPROVAL_TOOLS.includes(call.name)) {
            const outcome = await runner.executeRecovered(call, { signal, originTurnId: originId ?? task.id, visionCapable: model.inputModalities?.includes('image') ?? false, onLiveTool: deps.onLiveTool });
            if (signal.aborted) return { task, ok: false, errorMessage: 'Request cancelled.', runId: run.runId, stopReason: 'stopped' };
            task = { ...task, turns: [...task.turns, { role: 'tool', toolId: call.id, content: outcome.content, ...(outcome.failed ? { failed: true } : {}), trace: outcome.trace, startedAtMs: now(), finishedAtMs: now() }] };
          }
          replaceTask(task);
        }
        const mintId = deps.newId ?? (() => globalThis.crypto?.randomUUID?.() ?? `turn-${now()}`);
        const userTurn: SessionTurn = { role: 'user', content: input.text, id: mintId(), startedAtMs: now(), ...(input.attachments !== undefined ? { attachments: input.attachments } : {}) };
        task = { ...task, turns: [...task.turns, userTurn] };
        try { await persist(task, 'strict'); } // turn-start strict (S7-3/G-61)
        catch (error) { return { task: original, ok: false, errorMessage: errorText(error), runId: run.runId }; }
        if (signal.aborted) return { task, ok: false, errorMessage: 'Request cancelled.', runId: run.runId, stopReason: 'stopped' };
        const roundsResult = await runRounds(task, {
          signal, mode: input.mode, model, budgets,
          transport: ({ spec, signal: s, onDelta }) => runAccountTurnOnce(spec, { signal: s, onDelta: onDelta ?? deps.onDelta, transport: deps.transport }),
          executeToolCall: (call, opts) => runner.executeToolCall(call, opts),
          persist: async (t, tier) => { task = t; await persist(t, tier); },
          projectContextText: context === null ? null : [
            enabledSources(context.sources).map((s) => s.text).join('\n\n'),
            ...(skillsRender !== null && skillsRender.text !== '' ? [`[skills catalogue]\n${skillsRender.text}`] : []),
          ].filter((part) => part !== '').join('\n\n') || null,
          instructions,
          refreshInstructions: async () => buildInstructionSnapshot(enabledSources((await ports.projectContext(input.root)).sources).map((s) => ({ path: s.path, text: s.text }))),
          synthesize: deps.synthesiseEnabled === false ? undefined : async ({ content, signal: s }) => {
            const out = await runCodeSynthesis({ model, content, signal: s, transport: deps.transport });
            return { text: out.text, toolCallCount: out.toolCallCount };
          },
          onDelta: deps.onDelta, onLiveOutput: deps.onLiveOutput, onLiveTool: deps.onLiveTool, now, newId: mintId,
        });
        task = roundsResult.task;
        task = { ...task, ledger: accumulateLedger(task.ledger, { wireBytesIn: roundsResult.ledgerDelta.wireBytesIn, wireBytesOut: roundsResult.ledgerDelta.wireBytesOut, buckets: roundsResult.ledgerDelta.buckets }) };
        return { task, ok: roundsResult.stopReason === 'done', runId: run.runId, stopReason: roundsResult.stopReason, effectiveModelId: model.id, ...(roundsResult.errorMessage !== undefined ? { errorMessage: roundsResult.errorMessage } : {}) };
      } catch (error) {
        return { task, ok: false, errorMessage: errorText(error), ...(activeRunId !== null ? { runId: activeRunId } : {}) };
      } finally {
        // Settle tail, clear pending, end_run exactly once; skipped when begin refused (G-73a: no writes).
        try {
          if (began) {
            const settled = settleInterruptedTail(task, { marker: SETTLE_MARKER_STARTED });
            if (settled.task !== task) task = settled.task;
            if (task.pendingApproval !== undefined) { const { pendingApproval: _drop, ...rest } = task; task = rest as TaskRecord; }
            replaceTask(task);
            await deps.writer.save(deps.scope, snapshotOf(), 'coalesced').catch(() => undefined);
          }
        } catch { /* settle best-effort; slot must release */ }
        if (activeRunId !== null && !endRunCalled) {
          endRunCalled = true;
          await ports.endRun(activeRunId).catch(() => undefined);
        }
        runner.stopWaiters();
        activeController = null;
        activeRunId = null;
      }
    },
  };
  return coordinator;
}
