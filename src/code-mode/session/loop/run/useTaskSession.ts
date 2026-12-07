// Wiring-only orchestrator hook (session spec manifest: body <=200).
// The session bootstrap here is the ONLY readiness-latch setter
// (ST-06/ST-20): after the account-scope load settles it dispatches
// exactly one of readiness/ready | readiness/failed through the
// store's bootstrap-only dispatch. Reconcile runs per task on load
// (record/repair.ts). Title/archive/favorite write-back (S2-20) and
// goal record (S2-22) are pure record transforms persisted `strict`
// through the coalescing writer — the tasks folder (F10) never
// writes records itself. The content query seam (S2-21) delegates to
// the landed indexedAdapter scan. No transport/context/tool logic
// lives here; that is send.ts/rounds.ts/toolCalls.ts.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  useReadiness, useSessionBootstrapDispatch,
} from '../../../store/useStore.ts';
import {
  readinessFailureFor, type ReadinessAction, type ReadinessState,
} from '../../../store/readiness.ts';
import type { AgentMode, Permissions } from '../../../bridge/shapes/run.ts';
import type { ApprovalWaiterOutcome } from '../../../bridge/approval.ts';
import type { CoalescingWriter, ScopeRef } from '../../store/coalescingWriter.ts';
import type { HistoriesAdapter, ContentQueryResult } from '../../store/indexedAdapter.ts';
import {
  deferQueuedPromptToNextTurn, steerQueuedPrompt, type TaskRecord,
} from '../../record/schema.ts';
import { reconcileTask } from '../../record/repair.ts';
import type { AccountCatalog } from '../../catalog/accountCatalog.ts';
import {
  createTaskRunCoordinator,
  type SendDeps, type SendInput, type SendResult, type TaskRunCoordinator,
} from './send.ts';

export interface BootstrapResult {
  tasks: TaskRecord[];
  activeId: string | null;
  issues: string[];
}

/**
 * Session bootstrap (sole latch setter): load the scope snapshot,
 * reconcile each task, then fire the latch exactly once. An absent
 * scope is a ready empty session (lazy materialization: no write).
 */
export async function bootstrapTaskSession(deps: {
  writer: CoalescingWriter;
  scope: ScopeRef;
  dispatchReadiness: (action: ReadinessAction) => void;
}): Promise<BootstrapResult> {
  try {
    const envelope = await deps.writer.load(deps.scope);
    if (envelope === null) {
      deps.dispatchReadiness({ type: 'readiness/ready' });
      return { tasks: [], activeId: null, issues: [] };
    }
    const issues: string[] = [];
    const tasks = envelope.tasks.map((task) => {
      const reconciled = reconcileTask(task, { projectRoot: deps.scope.root });
      issues.push(...reconciled.issues);
      return reconciled.task;
    });
    deps.dispatchReadiness({ type: 'readiness/ready' });
    return { tasks, activeId: envelope.activeId, issues };
  } catch (error) {
    const message = error instanceof Error ? error.message : undefined;
    deps.dispatchReadiness({
      type: 'readiness/failed',
      error: readinessFailureFor('account-scope-load', message),
    });
    return { tasks: [], activeId: null, issues: [message ?? 'account-scope-load-failed'] };
  }
}

// --- S2-20/S2-22 pure record write-backs (fields landed in schema.ts) ---

export interface TitleArchiveFavoritePatch {
  title?: string;
  archivedAt?: number | null;
  favorite?: boolean;
}

/** Pure transform; sibling records untouched, unknown fields preserved. */
export function applyTitleArchiveFavorite(task: TaskRecord, patch: TitleArchiveFavoritePatch): TaskRecord {
  const next: TaskRecord = { ...task };
  if (patch.title !== undefined) {
    if (patch.title.trim() === '') delete next.title;
    else next.title = patch.title;
  }
  if (patch.archivedAt !== undefined) {
    if (patch.archivedAt === null) delete next.archivedAt;
    else next.archivedAt = patch.archivedAt;
  }
  if (patch.favorite !== undefined) next.favorite = patch.favorite;
  return next;
}

/** Pure goal transform: absent = no goal recorded, never inferred (S2-22). */
export function applyGoal(task: TaskRecord, text: string | null, nowMs: number): TaskRecord {
  if (text === null || text.trim() === '') {
    const next: TaskRecord = { ...task };
    delete next.goal;
    return next;
  }
  return { ...task, goal: { text: text.trim(), updatedAt: nowMs } };
}

export interface UseTaskSessionDeps {
  writer: CoalescingWriter;
  adapter?: HistoriesAdapter;
  scope: ScopeRef;
  catalog: AccountCatalog;
  ports?: SendDeps['ports'];
  locallySelectedId?: string;
}

export interface TaskSession {
  tasks: TaskRecord[];
  activeId: string | null;
  activeTask: TaskRecord | null;
  readiness: ReadinessState;
  notices: readonly string[];
  catalog: AccountCatalog;
  sendToTask(taskId: string, text: string, opts: { mode: AgentMode; root: string; accountId: string; permissions?: Permissions }): Promise<SendResult>;
  stop(): void;
  decideApproval(callId: string, outcome: ApprovalWaiterOutcome, reason?: string): boolean;
  dropApproval(callId: string): boolean;
  resolveApprovalElsewhere(callId: string): boolean;
  steer(taskId: string, text: string): void;
  deferQueued(taskId: string): void;
  setTitle(taskId: string, title: string): Promise<boolean>;
  setArchived(taskId: string, archived: boolean, nowMs?: number): Promise<boolean>;
  setFavorite(taskId: string, favorite: boolean): Promise<boolean>;
  setGoal(taskId: string, text: string | null): Promise<boolean>;
  queryContent(query: string): Promise<ContentQueryResult>;
  refreshCatalog(): Promise<unknown>;
}

const EMPTY_QUERY: ContentQueryResult = {
  matches: [], scannedTasks: 0, omittedTasks: 0, scannedTurns: 0, omittedMatches: 0,
};

export function useTaskSession(deps: UseTaskSessionDeps): TaskSession {
  const dispatchReadiness = useSessionBootstrapDispatch();
  const readiness = useReadiness();
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const tasksRef = useRef<TaskRecord[]>([]);
  const readinessRef = useRef<ReadinessState>(readiness);
  const readyWaiters = useRef<(() => void)[]>([]);
  const coordinatorRef = useRef<TaskRunCoordinator | null>(null);
  const bootKeyRef = useRef<string>('');
  const depsRef = useRef(deps);
  depsRef.current = deps;
  readinessRef.current = readiness;
  tasksRef.current = tasks;

  useEffect(() => {
    if (readiness.status !== 'pending') {
      const waiters = readyWaiters.current.splice(0);
      for (const resolve of waiters) resolve();
    }
  }, [readiness.status]);

  useEffect(() => {
    const key = `${deps.scope.accountId}::${deps.scope.root}`;
    if (bootKeyRef.current === key) return;
    bootKeyRef.current = key;
    let cancelled = false;
    void bootstrapTaskSession({
      writer: deps.writer, scope: deps.scope, dispatchReadiness,
    }).then((result) => {
      if (cancelled) return;
      setTasks(result.tasks);
      setActiveId(result.activeId);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deps.scope.accountId, deps.scope.root]);

  const pushNotice = useCallback((message: string): void => {
    setNotices((prev) => [...prev.slice(-19), message]);
  }, []);

  const getCoordinator = useCallback((): TaskRunCoordinator => {
    if (coordinatorRef.current === null) {
      const d = depsRef.current;
      coordinatorRef.current = createTaskRunCoordinator({
        writer: d.writer,
        scope: d.scope,
        catalog: d.catalog,
        ports: d.ports,
        locallySelectedId: d.locallySelectedId,
        getReadiness: () => readinessRef.current,
        waitForReady: () => new Promise<void>((resolve) => {
          if (readinessRef.current.status !== 'pending') resolve();
          else readyWaiters.current.push(resolve);
        }),
        snapshotTasks: () => tasksRef.current,
        onNotice: pushNotice,
      });
    }
    return coordinatorRef.current;
  }, [pushNotice]);

  const applyToTask = useCallback(async (
    taskId: string,
    transform: (task: TaskRecord) => TaskRecord,
  ): Promise<boolean> => {
    const d = depsRef.current;
    const current = tasksRef.current;
    const index = current.findIndex((t) => t.id === taskId);
    if (index < 0) return false;
    const nextTasks = current.map((t, i) => (i === index ? transform(t) : t));
    try {
      await d.writer.save(d.scope, { activeId, tasks: nextTasks }, 'strict');
    } catch {
      pushNotice('Saving task changes failed. Retry to continue.');
      return false;
    }
    setTasks(nextTasks);
    tasksRef.current = nextTasks;
    return true;
  }, [activeId, pushNotice]);

  const sendToTask = useCallback(async (
    taskId: string, text: string,
    opts: { mode: AgentMode; root: string; accountId: string; permissions?: Permissions },
  ): Promise<SendResult> => {
    const task = tasksRef.current.find((t) => t.id === taskId);
    if (task === undefined) {
      return { task: { id: taskId, turns: [] }, ok: false, errorMessage: 'Task not found.' };
    }
    const input: SendInput = { task, text, mode: opts.mode, root: opts.root, accountId: opts.accountId, permissions: opts.permissions };
    const result = await getCoordinator().send(input);
    setTasks((prev) => prev.map((t) => (t.id === taskId ? result.task : t)));
    return result;
  }, [getCoordinator]);

  const steer = useCallback((taskId: string, text: string): void => {
    setTasks((prev) => prev.map((t) => (t.id === taskId ? steerQueuedPrompt(t, text) : t)));
    const d = depsRef.current;
    void d.writer.save(d.scope, {
      activeId, tasks: tasksRef.current.map((t) => (t.id === taskId ? steerQueuedPrompt(t, text) : t)),
    }, 'coalesced').catch(() => undefined);
  }, [activeId]);

  const deferQueued = useCallback((taskId: string): void => {
    setTasks((prev) => prev.map((t) => (t.id === taskId ? deferQueuedPromptToNextTurn(t) : t)));
  }, []);

  const queryContent = useCallback(async (query: string): Promise<ContentQueryResult> => {
    const adapter = depsRef.current.adapter;
    if (adapter === undefined) return { ...EMPTY_QUERY };
    return adapter.queryTaskContent(depsRef.current.scope, query);
  }, []);

  return {
    tasks,
    activeId,
    activeTask: tasks.find((t) => t.id === activeId) ?? null,
    readiness,
    notices,
    catalog: deps.catalog,
    sendToTask,
    stop: useCallback(() => coordinatorRef.current?.stop(), []),
    decideApproval: useCallback((callId, outcome, reason) =>
      coordinatorRef.current?.decideApproval(callId, outcome, reason) ?? false, []),
    dropApproval: useCallback((callId) =>
      coordinatorRef.current?.dropApproval(callId) ?? false, []),
    resolveApprovalElsewhere: useCallback((callId) =>
      coordinatorRef.current?.resolveApprovalElsewhere(callId) ?? false, []),
    steer,
    deferQueued,
    setTitle: useCallback((taskId, title) =>
      applyToTask(taskId, (t) => applyTitleArchiveFavorite(t, { title })), [applyToTask]),
    setArchived: useCallback((taskId, archived, nowMs) =>
      applyToTask(taskId, (t) => applyTitleArchiveFavorite(t, { archivedAt: archived ? (nowMs ?? Date.now()) : null })), [applyToTask]),
    setFavorite: useCallback((taskId, favorite) =>
      applyToTask(taskId, (t) => applyTitleArchiveFavorite(t, { favorite })), [applyToTask]),
    setGoal: useCallback((taskId, text) =>
      applyToTask(taskId, (t) => applyGoal(t, text, Date.now())), [applyToTask]),
    queryContent,
    refreshCatalog: useCallback(() => depsRef.current.catalog.refresh(), []),
  };
}
