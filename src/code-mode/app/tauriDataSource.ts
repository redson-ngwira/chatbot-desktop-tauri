// Tauri-backed `CodeDataSource` (sync data.ts over async host commands; approvals/queue/editor/factory/events split out for size). Getters return cache copies; async results notify via DATA_CHANGED_EVENT. No reply fabricated.
import { noteFirstSend, type ChatMessage, type CodeDataSource, type SendOptions, type SessionItem } from './data.ts';
import { defaultInvoke, defaultListen, isTauriEnvironment, type TauriInvokeFn, type TauriListenFn } from './tauriEnv.ts';
import { fromCommandError } from '../bridge/faults.ts';
import { agentOpenInEditor } from '../bridge/ports/ide.ts'; import { createQueueStore } from './tauriQueue.ts';
import type { CodeSendOptions } from './sendTarget.ts';
import {
  getWorkspaceRoot, resolveWorkspaceRoot, subscribeWorkspaceRoot, workspaceLeaf,
} from './workspaceRoot.ts';
import { createApprovalStore, type AgentPendingApproval, type PendingApprovalDecision } from './tauriApproval.ts';
import { startAgentEventBridge } from './tauriEvents.ts';
export type { AgentPendingApproval, PendingApprovalDecision };
export type { ChatMessage, CodeDataSource, SessionItem };
export { isTauriEnvironment };
export type { TauriInvokeFn, TauriListenFn };
export interface TauriDataSourceDeps { invoke?: TauriInvokeFn; listen?: TauriListenFn; isTauri?: boolean }
export interface TauriDataSource extends CodeDataSource {
  /** Last local send action for a session (metadata only). Undefined until a send is attempted. */
  lastSendAction?(sessionId: string): CodeSendOptions['action'];
  isSending(sessionId: string): boolean;
  /** Ask the host to cancel the turn (`agent_cancel_turn`) and clear local sending state. */
  cancel(sessionId: string): void;
  /** Host-backed follow-up queue (tauriQueue.ts): queue/peeks are host commands; errors reject for a composer fault note. */
  queueMessage(sessionId: string, text: string): Promise<number>; queuedMessages(sessionId: string): string[]; removeQueuedMessage(sessionId: string, index: number): boolean;
  /** Resolves when initial hydrate (sessions+models+first thread) settles. */
  ready(): Promise<void>;
  dispose(): void;
  /** Pending call for a session (copy) or null; `once` executes and `decline` clears the host approval (tauriApproval.ts). */
  pendingApproval(sessionId: string): AgentPendingApproval | null;
  decideApproval(sessionId: string, decision: PendingApprovalDecision): Promise<void>;
  /** Selected workspace root (store); undefined until resolved/outside Tauri. */
  workspacePath(): string | undefined;
  /** Open via `agent_open_in_editor`; resolves the absolute path first. Rejections propagate. */
  openInEditor(): Promise<string>;
}
export type AgentModelItem = { id: string; label: string; facts?: string; unavailable?: string };
import { DATA_CHANGED_EVENT, type AgentEventWire } from './agentWire.ts';
export { DATA_CHANGED_EVENT };
export type { AgentEventWire };
export { AGENT_EVENT } from './agentWire.ts'; // Re-export for callers (bridge no longer uses it here).
const DEFAULT_FOLDER = 'Workspace';
interface AgentSendResult { status: 'completed' | 'needs_approval' | 'max_steps' | 'error' | (string & {}); text?: string; pendingApproval?: AgentPendingApproval | null }
export function createTauriDataSource(deps: TauriDataSourceDeps = {}): TauriDataSource {
  const tauriDefault = isTauriEnvironment(deps.isTauri);
  const invoke: TauriInvokeFn | undefined = deps.invoke ?? (tauriDefault ? defaultInvoke : undefined);
  const listenFn: TauriListenFn | undefined = deps.listen ?? (tauriDefault ? defaultListen : undefined);
  let sessionsCache: SessionItem[] = []; const messagesBySession = new Map<string, ChatMessage[]>();
  const fetchedSessions = new Set<string>(); const inFlightMessages = new Map<string, Promise<void>>();
  const archivedSessions = new Set<string>(); const pendingCreates = new Map<string, Promise<string>>();
  const inFlightSends = new Set<string>(); const lastSendActions = new Map<string, NonNullable<CodeSendOptions['action']>>();
  let modelsCache: AgentModelItem[] = []; let modelsFailed = false; let modelsRetryPromise: Promise<void> | null = null;
  let hydratePromise: Promise<void> | null = null; let sessionsRefreshPromise: Promise<void> | null = null; let disposed = false;
  let pendingCounter = 0; let messageCounter = 0; let eventBridge: ReturnType<typeof startAgentEventBridge> | null = null;
  const nextLocalId = (prefix: string): string => `${prefix}-${messageCounter += 1}-local`;
  const isPendingId = (id: string): boolean => id.startsWith('pending-');
  function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
    if (!invoke) return Promise.reject(new Error(`No Tauri invoke available for ${command}`));
    try { return Promise.resolve(invoke<T>(command, args)); } catch (err) { return Promise.reject(err); } }
  const fire = (command: string, args: Record<string, unknown>): void => { void call<unknown>(command, args).catch(() => undefined); }; // Fire-and-forget: rejection keeps optimistic cache.
  const notifyChanged = (): void => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(DATA_CHANGED_EVENT)); };
  const queues = createQueueStore({ invoke, isDropped: (id) => disposed || archivedSessions.has(id), notify: notifyChanged });
  const unsubscribeWorkspace = subscribeWorkspaceRoot(() => { if (!disposed) notifyChanged(); }); // Workspace changes rerender.
  async function fetchMessages(sessionId: string, force = false): Promise<void> {
    if (disposed || archivedSessions.has(sessionId)) return;
    if (!force && fetchedSessions.has(sessionId)) return;
    const existing = inFlightMessages.get(sessionId);
    if (existing) return existing;
    const task = (async (): Promise<void> => {
      try {
        const msgs = await call<ChatMessage[]>('agent_session_messages', { sessionId });
        if (disposed || archivedSessions.has(sessionId)) return;
        messagesBySession.set(sessionId, (msgs ?? []).map((m) => ({ ...m })));
        fetchedSessions.add(sessionId); notifyChanged();
      } catch { /* Keep cache; unfetched, so next messages() retries. */ }
      finally { inFlightMessages.delete(sessionId); }
    })();
    inFlightMessages.set(sessionId, task);
    return task;
  }
  function refreshSessions(): Promise<void> {
    if (sessionsRefreshPromise) return sessionsRefreshPromise;
    sessionsRefreshPromise = (async (): Promise<void> => {
      try {
        const list = await call<SessionItem[]>('agent_list_sessions', {});
        if (disposed) return;
        const serverCopies = (Array.isArray(list) ? list : []).map((s) => ({ ...s }));
        for (const s of serverCopies) archivedSessions.delete(s.id);
        const pendingLocal = sessionsCache.filter((s) => isPendingId(s.id) && !serverCopies.some((sv) => sv.id === s.id));
        sessionsCache = [...pendingLocal, ...serverCopies]; notifyChanged();
      } catch { /* Keep cache; initial ready() still resolves (settled). */ }
      finally { sessionsRefreshPromise = null; }
    })();
    return sessionsRefreshPromise;
  }
  function fetchModels(): Promise<void> {
    if (modelsRetryPromise) return modelsRetryPromise;
    modelsRetryPromise = (async (): Promise<void> => {
      try {
        const models = await call<AgentModelItem[]>('agent_models', {});
        if (!disposed) { modelsCache = (models ?? []).map((m) => ({ ...m })); modelsFailed = false; notifyChanged(); }
      } catch { if (!disposed) modelsFailed = true; /* Keep prior (initially empty) models. */ }
      finally { modelsRetryPromise = null; }
    })();
    return modelsRetryPromise;
  }
  /** Resolve the workspace root into the store (code_root, else cwd default). */
  function fetchFolder(): Promise<void> { return invoke ? resolveWorkspaceRoot(invoke).then(() => undefined, () => undefined) : Promise.resolve(); }
  // Approval store (deferred creation: needs helpers declared below).
  let approvals: ReturnType<typeof createApprovalStore> | null = null;
  function ensureApprovals(): ReturnType<typeof createApprovalStore> {
    approvals ??= createApprovalStore({
      invoke, isDropped: (id) => disposed || archivedSessions.has(id),
      refetch: (id, force) => fetchMessages(id, force), upsertMessage, nextLocalId, notify: notifyChanged,
    });
    return approvals;
  }
  /** Once-only lazy hydrate, kicked by first getter (models retry via models()). */
  function ensureHydrate(): Promise<void> {
    if (hydratePromise) return hydratePromise;
    if (!invoke) { hydratePromise = Promise.resolve(); return hydratePromise; }
    hydratePromise = (async (): Promise<void> => {
      await Promise.allSettled([refreshSessions(), fetchModels(), fetchFolder()]);
      const firstId = sessionsCache.find((s) => !isPendingId(s.id))?.id;
      if (firstId) {
        await fetchMessages(firstId);
        await ensureApprovals().fetchFor(firstId); // One restart-surviving approval call; errors swallowed.
      }
    })();
    return hydratePromise;
  }
  function upsertMessage(sessionId: string, message: ChatMessage): void {
    if (archivedSessions.has(sessionId)) return;
    const list = messagesBySession.get(sessionId) ?? [];
    const idx = list.findIndex((m) => m.id === message.id);
    if (idx >= 0) list[idx] = { ...message }; else list.push({ ...message });
    messagesBySession.set(sessionId, list);
  }
  // Event bridge (tauriEvents.ts): upserts/deltas land in the same cache.
  eventBridge = startAgentEventBridge({
    listen: listenFn,
    isDisposed: () => disposed,
    isArchived: (id) => archivedSessions.has(id),
    getThread: (id) => messagesBySession.get(id) ?? [],
    setThread: (id, list) => { messagesBySession.set(id, list); },
    nextLocalId,
    refreshSessions, onTurnDone: (id) => { void queues.refresh(id); },
    notify: notifyChanged,
  });
  function reconcileSessionId(tempId: string, serverItem: SessionItem | null): void { // Swap temp id for host id.
    const tempMessages = messagesBySession.get(tempId);
    messagesBySession.delete(tempId);
    fetchedSessions.delete(tempId);
    const idx = sessionsCache.findIndex((s) => s.id === tempId);
    if (idx < 0) return; // Archived/removed meanwhile: never resurrect.
    if (!serverItem) { sessionsCache.splice(idx, 1); return; } // Host refused (fork null).
    const dupIdx = sessionsCache.findIndex((s, i) => i !== idx && s.id === serverItem.id);
    if (dupIdx >= 0) sessionsCache.splice(dupIdx, 1);
    const at = sessionsCache.findIndex((s) => s.id === tempId);
    if (at >= 0) sessionsCache[at] = { ...serverItem };
    archivedSessions.delete(serverItem.id);
    if (tempMessages && tempMessages.length > 0) messagesBySession.set(serverItem.id, tempMessages);
    else { messagesBySession.delete(serverItem.id); fetchedSessions.delete(serverItem.id); }
    approvals?.reconcile(tempId, serverItem.id); queues.move(tempId, serverItem.id); // Approval + queue display follow the session id.
    notifyChanged();
  }
  function createSessionWithRoot(root: string | null): SessionItem {
    const tempId = `pending-${pendingCounter += 1}`;
    const boundRoot = root !== null && root.trim() !== '' ? root : undefined;
    const item: SessionItem = { id: tempId, title: 'New chat', updatedLabel: 'now', status: 'done', ...(boundRoot !== undefined ? { root: boundRoot } : {}) };
    sessionsCache.unshift(item); messagesBySession.set(tempId, []);
    const createArgs = boundRoot !== undefined ? { title: 'New chat', root: boundRoot } : { title: 'New chat' };
    pendingCreates.set(tempId, call<SessionItem>('agent_create_session', createArgs)
      .then((server) => { if (!disposed && server) reconcileSessionId(tempId, server); return server.id; }).catch(() => tempId));
    return { ...item };
  }
  return {
    sessions(): SessionItem[] { if (!disposed) void ensureHydrate(); return sessionsCache.map((s) => ({ ...s })); },
    messages(sessionId: string): ChatMessage[] {
      if (archivedSessions.has(sessionId)) return [];
      if (!disposed && !isPendingId(sessionId)) void fetchMessages(sessionId);
      return (messagesBySession.get(sessionId) ?? []).map((m) => ({ ...m }));
    },
    send(sessionId: string, text: string, opts?: SendOptions): void {
      const trimmed = text.trim();
      if (trimmed === '') return;
      const extra = opts as CodeSendOptions | undefined;
      const action = extra?.action ?? 'send';
      lastSendActions.set(sessionId, action);
      const list = messagesBySession.get(sessionId) ?? [];
      list.push({ kind: 'user', id: nextLocalId('user'), text: trimmed });
      messagesBySession.set(sessionId, list);
      const session = sessionsCache.find((s) => s.id === sessionId);
      // Title comes from the plain text, never from augmented context lines.
      if (session) { session.updatedLabel = 'now'; noteFirstSend(session, extra?.titleText ?? trimmed, getWorkspaceRoot()); }
      // Mode is a typed host argument so Rust can enforce read-only
      // modes at tool dispatch. Chips/uploads remain prompt context.
      const pending = pendingCreates.get(sessionId); pendingCreates.delete(sessionId);
      inFlightSends.add(sessionId);
      const sendArgs: Record<string, unknown> = { sessionId: '', text: trimmed, cwd: getWorkspaceRoot() ?? '' };
      if (opts?.model) sendArgs.model = opts.model;
      if (opts?.mode) sendArgs.mode = opts.mode;
      const sendTo = (id: string): Promise<void> => {
        lastSendActions.set(id, action);
        inFlightSends.add(id); inFlightSends.add(sessionId);
        return call<AgentSendResult>('agent_send_message', { ...sendArgs, sessionId: id })
          .then((result) => { ensureApprovals().capture(id, result); return fetchMessages(id, true); })
          .finally(() => { inFlightSends.delete(id); inFlightSends.delete(sessionId); });
      };
      void (pending ?? Promise.resolve(sessionId)).then(sendTo)
        .catch((err: unknown) => {
          const fault = fromCommandError(err);
          const current = messagesBySession.get(sessionId) ?? [];
          current.push({ kind: 'assistant', id: nextLocalId('assistant'), text: `Send failed: ${fault.message}` });
          messagesBySession.set(sessionId, current);
        }).finally(() => { inFlightSends.delete(sessionId); void queues.refresh(sessionId); notifyChanged(); });
    },
    lastSendAction(sessionId: string): CodeSendOptions['action'] { return lastSendActions.get(sessionId); },
    queueMessage(sessionId: string, text: string, options?: Pick<SendOptions, 'mode' | 'model'>): Promise<number> { return queues.queueMessage(sessionId, text, options); }, queuedMessages(sessionId: string): string[] { return queues.queuedMessages(sessionId); }, removeQueuedMessage(sessionId: string, index: number): boolean { return queues.removeQueuedMessage(sessionId, index); },
    isSending(sessionId: string): boolean { return inFlightSends.has(sessionId); },
    pendingApproval(sessionId: string): AgentPendingApproval | null { return approvals?.get(sessionId) ?? null; },
    decideApproval(sessionId: string, decision: PendingApprovalDecision): Promise<void> { return ensureApprovals().decide(sessionId, decision); },
    workspacePath(): string | undefined {
      const root = getWorkspaceRoot();
      if (!disposed && root === null && invoke) void fetchFolder();
      return root ?? undefined;
    },
    async openInEditor(): Promise<string> {
      const invoker = invoke ?? (async <T>(_command: string, _args?: Record<string, unknown>): Promise<T> => {
        throw new Error('Open in editor is only available in the desktop app');
      });
      const path = getWorkspaceRoot() ?? (await resolveWorkspaceRoot(invoker));
      return agentOpenInEditor(path, invoker);
    },
    cancel(sessionId: string): void {
      inFlightSends.delete(sessionId);
      // Cooperative host cancel in addition to local clearing; a late host
      // reply/delta may still upsert. Failures surface as formatted fault
      // text only (raw command prose stays in fault.wireMessage, never shown).
      if (invoke) void call<boolean>('agent_cancel_turn', { sessionId }).catch((err: unknown) => {
        if (disposed || archivedSessions.has(sessionId)) return;
        const current = messagesBySession.get(sessionId) ?? [];
        current.push({ kind: 'assistant', id: nextLocalId('assistant'), text: `Cancel failed: ${fromCommandError(err).message}` });
        messagesBySession.set(sessionId, current); notifyChanged();
      });
      notifyChanged();
    },
    // Central binding: every creation path files under the selected root.
    createSession(): SessionItem { return createSessionWithRoot(getWorkspaceRoot()); },
    createSessionInRoot(root: string | null): SessionItem { return createSessionWithRoot(root); },
    models(): AgentModelItem[] {
      if (!disposed) void ensureHydrate();
      if (!disposed && modelsFailed && modelsCache.length === 0) void fetchModels();
      return modelsCache.map((m) => ({ ...m }));
    },
    folderName(): string { if (!disposed) void ensureHydrate(); const root = getWorkspaceRoot(); return root !== null ? workspaceLeaf(root) : DEFAULT_FOLDER; },
    setPinned(sessionId: string, pinned: boolean): void {
      const session = sessionsCache.find((s) => s.id === sessionId);
      if (session) session.pinned = pinned;
      fire('agent_set_session_pinned', { sessionId, pinned });
    },
    renameSession(sessionId: string, title: string): void {
      const trimmed = title.trim();
      if (trimmed === '') return; // Mock parity: blank no-op, no invoke.
      const session = sessionsCache.find((s) => s.id === sessionId);
      if (session) session.title = trimmed;
      fire('agent_rename_session', { sessionId, title: trimmed });
    },
    setUnread(sessionId: string, unread: boolean): void { const s = sessionsCache.find((x) => x.id === sessionId); if (s) s.unread = unread; fire('agent_set_session_unread', { sessionId, unread }); },
    forkSession(sessionId: string): SessionItem | null {
      const source = sessionsCache.find((s) => s.id === sessionId);
      if (!source) return null;
      pendingCounter += 1;
      const tempId = `pending-fork-${pendingCounter}`;
      const item: SessionItem = { id: tempId, title: `Copy of ${source.title}`, updatedLabel: 'now', status: 'done', ...(source.root !== undefined ? { root: source.root } : {}) };
      sessionsCache.unshift(item);
      messagesBySession.set(tempId, (messagesBySession.get(sessionId) ?? []).map((m) => ({ ...m })));
      pendingCreates.set(tempId, call<SessionItem | null>('agent_fork_session', { sessionId })
        .then((server) => { if (!disposed) reconcileSessionId(tempId, server ?? null); return server?.id ?? tempId; })
        .catch(() => tempId)); // Keep optimistic temp copy (no retry).
      return { ...item };
    },
    archiveSession(sessionId: string): void {
      archivedSessions.add(sessionId);
      const idx = sessionsCache.findIndex((s) => s.id === sessionId);
      if (idx >= 0) sessionsCache.splice(idx, 1);
      messagesBySession.delete(sessionId);
      fetchedSessions.delete(sessionId);
      approvals?.clear(sessionId); queues.drop(sessionId);
      fire('agent_archive_session', { sessionId });
    },
    ready(): Promise<void> { return ensureHydrate(); },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      unsubscribeWorkspace();
      eventBridge?.dispose();
      // In-flight fetches drop results via disposed checks.
    },
  };
}
/** Default factory lives in defaultDataSource.ts (size-budget split). */
export { createDefaultDataSource, createDefaultDataSourceOnce } from './defaultDataSource.ts';
