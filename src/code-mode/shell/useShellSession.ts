// Session assembly hook for the Code shell composition root:
// the REAL landed assembly path — `bootstrapTaskSession` (sole
// readiness-latch setter, ST-20) + `createTaskRunCoordinator`
// (session/loop/send.ts), the same coordinator useTaskSession
// wraps. The hook wrapper exposes no create/select-task setter and
// no live-delta callback, so composition owns tasks state here:
// one coordinator for every send/stop/approval, live streaming
// text, queue/title/goal write-backs through the coalescing
// writer, and a writer-snapshot poll surfacing the live approval
// the coordinator persists (strict) before registering its waiter.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReadiness, useSessionBootstrapDispatch } from '../store/useStore.ts';
import type { ReadinessState } from '../store/readiness.ts';
import { createCoalescingWriter } from '../session/store/coalescingWriter.ts';
import { createBrowserHistoriesBackend, createHistoriesAdapter, type HistoriesAdapter } from '../session/store/indexedAdapter.ts';
import { createDraftAdapter, type DraftAdapter } from '../session/store/draftAdapter.ts';
import { createAccountCatalog, type AccountCatalog, type AccountCatalogState } from '../session/catalog/accountCatalog.ts';
import { bootstrapTaskSession, applyGoal, applyTitleArchiveFavorite } from '../session/loop/useTaskSession.ts';
import { createTaskRunCoordinator, type LiveToolEvent, type TaskRunCoordinator } from '../session/loop/send.ts';
import { enqueueQueuedPrompt, popQueuedPrompt, queuedPromptsOf, steerQueuedPrompt, clearQueuedPrompt, withQueuedPrompts, type TaskRecord } from '../session/record/schema.ts';
import { decisionRequestFromPending, type ShellSession, type TaskPatch } from './compositionModel.ts';

export interface UseShellSessionDeps { accountId: string; root: string | null | undefined }

function mintId(prefix: string): string {
  return globalThis.crypto?.randomUUID?.() ?? `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
}

export function useShellSession(deps: UseShellSessionDeps): ShellSession {
  const dispatchReadiness = useSessionBootstrapDispatch(); const readiness = useReadiness();
  const [tasks, setTasks] = useState<TaskRecord[]>([]); const [activeId, setActiveId] = useState<string | null>(null);
  const [notices, setNotices] = useState<string[]>([]); const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [runStartedAtMs, setRunStartedAtMs] = useState<number | null>(null); const [lastOutputAtMs, setLastOutputAtMs] = useState<number | null>(null);
  const [liveText, setLiveText] = useState(''); const [livePendingApproval, setLivePendingApproval] = useState<ShellSession['livePendingApproval']>(null);
  const [catalogState, setCatalogState] = useState<AccountCatalogState>({ catalog: null, status: 'idle', generation: 0 });
  const tasksRef = useRef<TaskRecord[]>([]); const activeIdRef = useRef<string | null>(null); const busyRef = useRef<string | null>(null);
  const readinessRef = useRef<ReadinessState>(readiness); const waitersRef = useRef<(() => void)[]>([]);
  const coordRef = useRef<{ key: string; coord: TaskRunCoordinator } | null>(null); const depsRef = useRef(deps);
  const liveToolListeners = useRef<Set<(e: LiveToolEvent) => void>>(new Set());
  depsRef.current = deps; readinessRef.current = readiness; tasksRef.current = tasks; activeIdRef.current = activeId; busyRef.current = busyTaskId;

  const infraRef = useRef<{ adapter: HistoriesAdapter; draft: DraftAdapter } | null>(null);
  if (infraRef.current === null) {
    const backend = createBrowserHistoriesBackend();
    const legacy = typeof localStorage === 'undefined' ? undefined : localStorage;
    infraRef.current = { adapter: createHistoriesAdapter(backend, legacy), draft: createDraftAdapter(backend) };
  }
  const writerRef = useRef<ReturnType<typeof createCoalescingWriter> | null>(null);
  if (writerRef.current === null) writerRef.current = createCoalescingWriter(infraRef.current.adapter);
  const writer = writerRef.current;
  const catalog = useMemo<AccountCatalog>(() => createAccountCatalog({ accountId: deps.accountId, onChange: setCatalogState }), [deps.accountId]);
  const scope = useMemo(() => ({ accountId: deps.accountId, root: deps.root ?? '' }), [deps.accountId, deps.root]);
  const scopeRef = useRef(scope); scopeRef.current = scope;

  useEffect(() => { void catalog.ensureCatalog(); }, [catalog]);
  useEffect(() => {
    if (readiness.status !== 'pending') { const waiters = waitersRef.current.splice(0); for (const resolve of waiters) resolve(); }
  }, [readiness.status]);

  const scopeKey = `${scope.accountId}::${scope.root}`; const rootPending = deps.root === undefined;
  useEffect(() => {
    if (rootPending) return;
    let cancelled = false;
    setBusyTaskId(null); setLiveText(''); setLivePendingApproval(null);
    void bootstrapTaskSession({ writer, scope, dispatchReadiness }).then((result) => {
      if (cancelled) return;
      setTasks(result.tasks); setActiveId(result.activeId);
      for (const issue of result.issues) setNotices((prev) => [...prev.slice(-19), issue]);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, rootPending]);

  // Live approval surface: the coordinator persists the pending
  // approval (strict, writer memory) BEFORE registering the waiter
  // and exposes no change callback — poll the snapshot while a run
  // is in flight and map the persisted record for the card.
  useEffect(() => {
    if (busyTaskId === null) { setLivePendingApproval(null); return; }
    const poll = (): void => {
      const snap = writer.pendingSnapshot(scopeRef.current);
      const task = snap?.tasks.find((t) => t.id === busyTaskId);
      const req = decisionRequestFromPending(task?.pendingApproval);
      setLivePendingApproval((prev) => (prev?.callId === req?.callId ? prev : req));
    };
    poll();
    const timer = setInterval(poll, 200);
    return () => clearInterval(timer);
  }, [busyTaskId, writer]);

  const pushNotice = useCallback((message: string): void => { setNotices((prev) => [...prev.slice(-19), message]); }, []);

  const getCoordinator = useCallback((): TaskRunCoordinator => {
    const d = depsRef.current; const key = `${d.accountId}::${d.root ?? ''}`;
    const held = coordRef.current;
    if (held !== null && (held.key === key || busyRef.current !== null)) return held.coord;
    const coord = createTaskRunCoordinator({
      writer, scope: { accountId: d.accountId, root: d.root ?? '' }, catalog,
      getReadiness: () => readinessRef.current,
      waitForReady: () => new Promise<void>((resolve) => {
        if (readinessRef.current.status !== 'pending') resolve(); else waitersRef.current.push(resolve);
      }),
      snapshotTasks: () => tasksRef.current, onNotice: pushNotice,
      onLiveTool: (e) => { for (const cb of liveToolListeners.current) { try { cb(e); } catch { /* subscriber isolation */ } } },
      onDelta: (chunk) => { setLiveText((prev) => prev + chunk); setLastOutputAtMs(Date.now()); },
    });
    coordRef.current = { key, coord };
    return coord;
  }, [catalog, pushNotice, writer]);

  const applyToTask = useCallback(async (taskId: string, transform: (task: TaskRecord) => TaskRecord): Promise<boolean> => {
    const current = tasksRef.current; const index = current.findIndex((t) => t.id === taskId);
    if (index < 0) return false;
    const nextTasks = current.map((t, i) => (i === index ? transform(t) : t));
    try { await writer.save(scopeRef.current, { activeId: activeIdRef.current, tasks: nextTasks }, 'strict'); }
    catch { pushNotice('Saving task changes failed. Retry to continue.'); return false; }
    setTasks(nextTasks); tasksRef.current = nextTasks;
    return true;
  }, [pushNotice, writer]);

  const createTask = useCallback(async (): Promise<string | null> => {
    const root = depsRef.current.root;
    if (root === undefined || root === null) { pushNotice('Open a project folder first — tasks live inside a project.'); return null; }
    const now = Date.now();
    const record: TaskRecord = { id: mintId('task'), turns: [], root, createdAtMs: now, updatedAtMs: now };
    const nextTasks = [...tasksRef.current, record];
    try { await writer.save(scopeRef.current, { activeId: record.id, tasks: nextTasks }, 'strict'); }
    catch { pushNotice('Saving the new task failed. Retry to continue.'); return null; }
    setTasks(nextTasks); tasksRef.current = nextTasks; setActiveId(record.id); activeIdRef.current = record.id;
    return record.id;
  }, [pushNotice, writer]);

  const sendToTask = useCallback<ShellSession['sendToTask']>(async (taskId, text, opts) => {
    const task = tasksRef.current.find((t) => t.id === taskId);
    if (task === undefined) return { task: { id: taskId, turns: [] }, ok: false, errorMessage: 'Task not found.' };
    setBusyTaskId(taskId); setRunStartedAtMs(Date.now()); setLastOutputAtMs(null); setLiveText('');
    try {
      const result = await getCoordinator().send({
        task, text, mode: opts.mode, root: scopeRef.current.root, accountId: opts.accountId,
        ...(opts.attachments !== undefined ? { attachments: opts.attachments } : {}),
      });
      let finalTask = result.task;
      const current = tasksRef.current.find((t) => t.id === taskId);
      if (current !== undefined) {
        const known = new Set(queuedPromptsOf(finalTask).map((q) => q.id));
        const extra = queuedPromptsOf(current).filter((q) => !known.has(q.id));
        if (extra.length > 0) {
          finalTask = withQueuedPrompts(finalTask, [...queuedPromptsOf(finalTask), ...extra]);
          const merged = tasksRef.current.map((t) => (t.id === taskId ? finalTask : t));
          await writer.save(scopeRef.current, { activeId: activeIdRef.current, tasks: merged }, 'coalesced').catch(() => undefined);
        }
      }
      const nextTasks = tasksRef.current.map((t) => (t.id === taskId ? finalTask : t));
      setTasks(nextTasks); tasksRef.current = nextTasks;
      return { ...result, task: finalTask };
    } finally {
      setBusyTaskId((prev) => (prev === taskId ? null : prev)); setRunStartedAtMs(null); setLiveText('');
    }
  }, [getCoordinator, writer]);

  const updateTask = useCallback(async (taskId: string, patch: TaskPatch): Promise<boolean> => applyToTask(taskId, (task) => {
    let next = task; const taf: Parameters<typeof applyTitleArchiveFavorite>[1] = {};
    if (patch.title !== undefined && patch.title !== null) taf.title = patch.title;
    if (patch.archived !== undefined) taf.archivedAt = patch.archived ? Date.now() : null;
    if (patch.favorite !== undefined) taf.favorite = patch.favorite;
    if (Object.keys(taf).length > 0) next = applyTitleArchiveFavorite(next, taf);
    if (patch.goal !== undefined) next = applyGoal(next, patch.goal, Date.now());
    if (patch.mode !== undefined) next = { ...next, mode: patch.mode };
    if (patch.modelId !== undefined) next = { ...next, modelId: patch.modelId };
    if (patch.permissions !== undefined) next = { ...next, permissions: patch.permissions };
    return { ...next, updatedAtMs: Date.now() };
  }), [applyToTask]);

  const deleteTask = useCallback(async (taskId: string): Promise<boolean> => {
    const nextTasks = tasksRef.current.filter((t) => t.id !== taskId);
    const nextActive = activeIdRef.current === taskId ? (nextTasks[0]?.id ?? null) : activeIdRef.current;
    try { await writer.save(scopeRef.current, { activeId: nextActive, tasks: nextTasks }, 'strict'); }
    catch { pushNotice('Deleting the task failed. Retry to continue.'); return false; }
    setTasks(nextTasks); tasksRef.current = nextTasks; setActiveId(nextActive); activeIdRef.current = nextActive;
    return true;
  }, [pushNotice, writer]);

  const queuePrompt = useCallback(async (taskId: string, text: string, gesture: 'queue' | 'steer'): Promise<boolean> =>
    applyToTask(taskId, (task) => (gesture === 'steer' ? steerQueuedPrompt(task, text) : enqueueQueuedPrompt(task, text))), [applyToTask]);
  const popQueued = useCallback(async (taskId: string): Promise<string | null> => {
    const task = tasksRef.current.find((t) => t.id === taskId);
    const head = task === undefined ? undefined : queuedPromptsOf(task)[0];
    if (head === undefined) return null;
    const ok = await applyToTask(taskId, (t) => popQueuedPrompt(t, head.id).task);
    return ok ? head.text : null;
  }, [applyToTask]);
  const clearQueued = useCallback(async (taskId: string): Promise<boolean> => applyToTask(taskId, (t) => clearQueuedPrompt(t)), [applyToTask]);
  const setActiveTask = useCallback((taskId: string | null): void => { setActiveId(taskId); activeIdRef.current = taskId; }, []);

  return {
    tasks, activeTaskId: activeId, setActiveTask, accountId: deps.accountId, root: deps.root ?? null,
    models: catalogState.catalog?.models ?? [], defaultModelId: catalogState.catalog?.defaultModelId ?? null,
    catalogNotice: catalogState.notice ?? null, busyTaskId, runStartedAtMs, lastOutputAtMs,
    liveText: busyTaskId === null ? '' : liveText, livePendingApproval, notices,
    createTask, sendToTask, updateTask, deleteTask, queuePrompt, popQueued, clearQueued,
    stop: useCallback(() => coordRef.current?.coord.stop(), []),
    pendingQuestion: useCallback(() => coordRef.current?.coord.pendingQuestion() ?? null, []),
    answerQuestion: useCallback((callId: string, answer: Parameters<TaskRunCoordinator['answerQuestion']>[1]) => coordRef.current?.coord.answerQuestion(callId, answer) ?? false, []),
    skipQuestion: useCallback((callId: string) => coordRef.current?.coord.skipQuestion(callId) ?? false, []),
    onLiveTool: useCallback((cb: (e: LiveToolEvent) => void) => {
      liveToolListeners.current.add(cb);
      return () => { liveToolListeners.current.delete(cb); };
    }, []),
    decideApproval: useCallback((callId, outcome, reason) => coordRef.current?.coord.decideApproval(callId, outcome, reason) ?? false, []),
    dropApproval: useCallback((callId) => coordRef.current?.coord.dropApproval(callId) ?? false, []),
    queryContent: useCallback((query: string) => infraRef.current!.adapter.queryTaskContent(scopeRef.current, query), []),
    loadDraft: useCallback((taskId: string) => infraRef.current!.draft.loadDraft(scopeRef.current, taskId), []),
    saveDraft: useCallback(async (taskId: string, draft) => {
      try { await infraRef.current!.draft.saveDraft(scopeRef.current, taskId, draft); } catch { /* memory draft stays authoritative */ }
    }, []),
    clearDraft: useCallback(async (taskId: string) => {
      try { await infraRef.current!.draft.clearDraft(scopeRef.current, taskId); } catch { /* stale draft tolerated */ }
    }, []),
    refreshCatalog: useCallback(() => catalog.refresh(), [catalog]),
  };
}
