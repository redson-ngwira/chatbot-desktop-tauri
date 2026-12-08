// Tauri-backed `CodeDataSource` (sync interface data.ts over async host commands).
// Host commands (Rust landing concurrently; this is the contract):
// agent_list_sessions {}->SessionItem[]; agent_create_session {title?}->SessionItem;
// agent_session_messages {sessionId}->ChatMessage[]; agent_rename_session {sessionId,title}->bool;
// agent_set_session_pinned {sessionId,pinned}->bool; agent_set_session_unread {sessionId,unread}->bool;
// agent_fork_session {sessionId}->SessionItem|null; agent_archive_session {sessionId}->bool;
// agent_models {}->{id,label,facts?,unavailable?}[]; agent_send_message {sessionId,text,model?,cwd}->{status,text?}
// Event evidence: protocol.rs:13 AGENT_EVENT="agent://event"; protocol.rs:149-167 AgentEvent
// serde tag="type" rename_all kebab-case rename_all_fields camelCase (crate copy
// crates/protocol/src/items/mod.rs:156-188): message{sessionId,message}, assistant-delta
// {sessionId,messageId,text}, tool-update{sessionId,message} (not bare "tool"), turn-done
// {sessionId,workedLabel?}, turn-error{sessionId,message:string}, session-updated{sessionId}.
// MessageDto (protocol.rs:60) tags "kind" kebab-case = data.ts ChatMessage, used as-is.
// Sync-interface limits: getters return cache copies now; async results surface on
// CodeApp's next rerender trigger (wiring ready() to rerender is CodeApp work outside
// this slice). No reply is fabricated: failed sends append "Send failed: ...". folderName
// is 'Workspace': no cwd/host command in this slice resolves the folder, none invented.
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { listen as tauriListen } from '@tauri-apps/api/event';
import { createMockDataSource, type ChatMessage, type CodeDataSource, type SessionItem } from './data.ts';
export type { ChatMessage, CodeDataSource, SessionItem };
/** Same invoke shape as bridge ports (ports/runs.ts BridgeInvoke). */
export type TauriInvokeFn = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
export type TauriListenFn = (eventName: string, handler: (event: { payload: unknown }) => void) => Promise<() => void>;
export interface TauriDataSourceDeps { invoke?: TauriInvokeFn; listen?: TauriListenFn; isTauri?: boolean }
export interface TauriDataSource extends CodeDataSource {
  /** Resolves when initial hydrate (sessions+models+first thread) settles. */
  ready(): Promise<void>;
  dispose(): void;
}
export type AgentModelItem = { id: string; label: string; facts?: string; unavailable?: string };
/** Wire shape of `agent://event` payloads (see header evidence). */
export type AgentEventWire =
  | { type: 'message'; sessionId: string; message: ChatMessage }
  | { type: 'assistant-delta'; sessionId: string; messageId: string; text: string }
  | { type: 'tool-update'; sessionId: string; message: ChatMessage }
  | { type: 'turn-done'; sessionId: string; workedLabel?: string }
  | { type: 'turn-error'; sessionId: string; message: string }
  | { type: 'session-updated'; sessionId: string };
export const AGENT_EVENT = 'agent://event';
export const DATA_CHANGED_EVENT = 'redchats-agent-data-changed';
const DEFAULT_FOLDER = 'Workspace';
/** Tauri detection; no prior `__TAURI__` pattern in src/ (grep 2026-12-08), first home here. */
export function isTauriEnvironment(explicit?: boolean): boolean {
  if (explicit !== undefined) return explicit;
  const g = globalThis as { __TAURI_INTERNALS__?: unknown; __TAURI__?: unknown };
  return g.__TAURI_INTERNALS__ !== undefined || g.__TAURI__ !== undefined;
}
const defaultInvoke: TauriInvokeFn = tauriInvoke;
const defaultListen: TauriListenFn = async (eventName, handler) => {
  const unlisten = await tauriListen<unknown>(eventName, (event) => handler(event));
  return unlisten;
};
interface AgentSendResult { status: 'completed' | 'needs_approval' | 'max_steps' | 'error' | (string & {}); text?: string }
export function createTauriDataSource(deps: TauriDataSourceDeps = {}): TauriDataSource {
  const tauriDefault = isTauriEnvironment(deps.isTauri);
  const invoke: TauriInvokeFn | undefined = deps.invoke ?? (tauriDefault ? defaultInvoke : undefined);
  const listenFn: TauriListenFn | undefined = deps.listen ?? (tauriDefault ? defaultListen : undefined);
  let sessionsCache: SessionItem[] = [];
  const messagesBySession = new Map<string, ChatMessage[]>();
  const fetchedSessions = new Set<string>();
  const inFlightMessages = new Map<string, Promise<void>>();
  const archivedSessions = new Set<string>();
  let modelsCache: AgentModelItem[] = [];
  let hydratePromise: Promise<void> | null = null; let sessionsRefreshPromise: Promise<void> | null = null;
  let unlistenFn: (() => void) | null = null; let disposed = false;
  const pendingCreates = new Map<string, Promise<string>>();
  let pendingCounter = 0; let messageCounter = 0;
  function nextLocalId(prefix: string): string {
    messageCounter += 1;
    return `${prefix}-${messageCounter}-local`;
  }
  const isPendingId = (id: string): boolean => id.startsWith('pending-');
  function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
    if (!invoke) return Promise.reject(new Error(`No Tauri invoke available for ${command}`));
    try { return Promise.resolve(invoke<T>(command, args)); } catch (err) { return Promise.reject(err); }
  }
  /** Fire-and-forget mutation leg: rejection keeps the optimistic cache. */
  function fire(command: string, args: Record<string, unknown>): void {
    void call<unknown>(command, args).catch(() => undefined);
  }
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
        fetchedSessions.add(sessionId);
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
        sessionsCache = [...pendingLocal, ...serverCopies];
      } catch { /* Keep cache; initial ready() still resolves (settled). */ }
      finally { sessionsRefreshPromise = null; }
    })();
    return sessionsRefreshPromise;
  }
  /** Once-only lazy hydrate, kicked by first getter (no retry). */
  function ensureHydrate(): Promise<void> {
    if (hydratePromise) return hydratePromise;
    if (!invoke) { hydratePromise = Promise.resolve(); return hydratePromise; }
    hydratePromise = (async (): Promise<void> => {
      const fetchModels = async (): Promise<void> => {
        try {
          const models = await call<AgentModelItem[]>('agent_models', {});
          if (!disposed) modelsCache = (models ?? []).map((m) => ({ ...m }));
        } catch { /* Keep prior (initially empty) models. */ }
      };
      await Promise.allSettled([refreshSessions(), fetchModels()]);
      const firstId = sessionsCache.find((s) => !isPendingId(s.id))?.id;
      if (firstId) await fetchMessages(firstId);
    })();
    return hydratePromise;
  }
  const notifyChanged = (): void => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(DATA_CHANGED_EVENT)); };
  function upsertMessage(sessionId: string, message: ChatMessage): void {
    if (archivedSessions.has(sessionId)) return;
    const list = messagesBySession.get(sessionId) ?? [];
    const idx = list.findIndex((m) => m.id === message.id);
    if (idx >= 0) list[idx] = { ...message }; else list.push({ ...message });
    messagesBySession.set(sessionId, list);
  }
  function handleAgentEvent(payload: unknown): void {
    if (disposed || !payload || typeof payload !== 'object') return;
    const ev = payload as AgentEventWire;
    switch (ev.type) {
      case 'message':
      case 'tool-update':
        if (ev.sessionId && ev.message && typeof ev.message === 'object') upsertMessage(ev.sessionId, ev.message);
        break;
      case 'assistant-delta': {
        if (!ev.sessionId || !ev.messageId || archivedSessions.has(ev.sessionId)) break;
        const list = messagesBySession.get(ev.sessionId) ?? [];
        const idx = list.findIndex((m) => m.id === ev.messageId);
        const current = idx >= 0 ? list[idx] : undefined;
        if (current?.kind === 'assistant') list[idx] = { ...current, text: current.text + ev.text };
        else if (idx < 0) list.push({ kind: 'assistant', id: ev.messageId, text: ev.text });
        messagesBySession.set(ev.sessionId, list);
        break;
      }
      case 'turn-error':
        if (ev.sessionId) upsertMessage(ev.sessionId, { kind: 'assistant', id: nextLocalId('error'), text: String(ev.message ?? 'Agent turn failed') });
        break;
      case 'turn-done': break; // workedLabel only; content arrived via message/delta.
      case 'session-updated': void refreshSessions(); break;
      default: break;
    }
    notifyChanged();
  }
  if (listenFn) {
    void (async (): Promise<void> => {
      try {
        const unlisten = await listenFn(AGENT_EVENT, (event) => {
          const payload = (event as { payload?: unknown })?.payload ?? event;
          handleAgentEvent(payload);
        });
        if (disposed) { try { unlisten?.(); } catch { /* already gone */ } }
        else unlistenFn = typeof unlisten === 'function' ? unlisten : null;
      } catch { /* No event stream: send() refetch still converges the thread. */ }
    })();
  }
  /** Swap an optimistic temp session id for the host id (create/fork). */
  function reconcileSessionId(tempId: string, serverItem: SessionItem | null): void {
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
    notifyChanged();
  }
  return {
    sessions(): SessionItem[] {
      if (!disposed) void ensureHydrate();
      return sessionsCache.map((s) => ({ ...s }));
    },
    messages(sessionId: string): ChatMessage[] {
      if (archivedSessions.has(sessionId)) return [];
      if (!disposed && !isPendingId(sessionId)) void fetchMessages(sessionId);
      return (messagesBySession.get(sessionId) ?? []).map((m) => ({ ...m }));
    },
    send(sessionId: string, text: string): void {
      const trimmed = text.trim();
      if (trimmed === '') return;
      const list = messagesBySession.get(sessionId) ?? [];
      list.push({ kind: 'user', id: nextLocalId('user'), text: trimmed });
      messagesBySession.set(sessionId, list);
      const session = sessionsCache.find((s) => s.id === sessionId);
      if (session) session.updatedLabel = 'now';
      // data.ts carries no model/cwd; cwd='' leaves the root to the host.
      const pending = pendingCreates.get(sessionId); pendingCreates.delete(sessionId);
      const sendTo = (id: string): Promise<void> => call<AgentSendResult>('agent_send_message', { sessionId: id, text: trimmed, cwd: '' }).then(() => fetchMessages(id, true));
      void (pending ?? Promise.resolve(sessionId)).then(sendTo)
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          const current = messagesBySession.get(sessionId) ?? [];
          current.push({ kind: 'assistant', id: nextLocalId('assistant'), text: `Send failed: ${msg}` });
          messagesBySession.set(sessionId, current);
        }).finally(() => notifyChanged());
    },
    createSession(): SessionItem {
      pendingCounter += 1;
      const tempId = `pending-${pendingCounter}`;
      const item: SessionItem = { id: tempId, title: 'New chat', updatedLabel: 'now', status: 'done' };
      sessionsCache.unshift(item);
      messagesBySession.set(tempId, []);
      pendingCreates.set(tempId, call<SessionItem>('agent_create_session', { title: 'New chat' })
        .then((server) => { if (!disposed && server) reconcileSessionId(tempId, server); return server.id; })
        .catch(() => tempId)); // Keep optimistic temp session (no retry).
      return { ...item };
    },
    models(): AgentModelItem[] {
      if (!disposed) void ensureHydrate();
      return modelsCache.map((m) => ({ ...m }));
    },
    folderName(): string { return DEFAULT_FOLDER; },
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
    setUnread(sessionId: string, unread: boolean): void {
      const session = sessionsCache.find((s) => s.id === sessionId);
      if (session) session.unread = unread;
      fire('agent_set_session_unread', { sessionId, unread });
    },
    forkSession(sessionId: string): SessionItem | null {
      const source = sessionsCache.find((s) => s.id === sessionId);
      if (!source) return null;
      pendingCounter += 1;
      const tempId = `pending-fork-${pendingCounter}`;
      const item: SessionItem = { id: tempId, title: `Copy of ${source.title}`, updatedLabel: 'now', status: 'done' };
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
      fire('agent_archive_session', { sessionId });
    },
    ready(): Promise<void> { return ensureHydrate(); },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      try { unlistenFn?.(); } catch { /* already gone */ }
      unlistenFn = null;
      // Pending listen resolves into disposed branch and unlistens itself;
      // in-flight fetches drop results via their disposed checks.
    },
  };
}
/** Tauri globals -> real invoke/listen; else mock wrapped with ready/dispose (browser preview). */
export function createDefaultDataSource(): TauriDataSource {
  if (isTauriEnvironment()) return createTauriDataSource({ isTauri: true });
  const mock = createMockDataSource();
  return { ...mock, ready: async () => undefined, dispose: () => undefined };
}
/** Shared lazy default, created once (CodeApp default-prop singleton). */
let sharedDefaultDataSource: TauriDataSource | null = null;
export function createDefaultDataSourceOnce(): TauriDataSource {
  sharedDefaultDataSource ??= createDefaultDataSource();
  return sharedDefaultDataSource;
}
