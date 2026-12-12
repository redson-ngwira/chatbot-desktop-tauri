// Agent event fan-in for the Tauri data source (extracted from
// tauriDataSource.ts for the size budget, mirroring tauriEnv.ts).
// Listens on AGENT_EVENT ("agent://event"); AgentEvent is tag="type"
// kebab-case with camelCase fields: message/tool-update
// {sessionId,message}, assistant-delta/reasoning-delta {sessionId,messageId,text},
// turn-done {sessionId,workedLabel?} (content arrived via
// message/delta), turn-error {sessionId,message}, session-updated
// {sessionId}. MessageDto tag "kind" = ChatMessage as-is.
import { AGENT_EVENT, AGENT_TURN_NOTICE, type AgentTurnNotice, type AgentEventWire } from './agentWire.ts';
import type { ChatMessage, ContextCompactionNotice } from './data.ts';
import type { TauriListenFn } from './tauriEnv.ts';

export interface AgentEventDeps {
  listen: TauriListenFn | undefined;
  /** True once the data source is disposed (events must drop). */
  isDisposed(): boolean;
  /** True for archived sessions (their threads must stay gone). */
  isArchived(sessionId: string): boolean;
  /** Thread cache access (upsert mirrors the data source's semantics). */
  getThread(sessionId: string): ChatMessage[];
  setThread(sessionId: string, messages: ChatMessage[]): void;
  nextLocalId(prefix: string): string;
  /** Re-list sessions after a session-updated event. */
  refreshSessions(): Promise<void>;
  /** A turn settled: refresh host-side follow-up queue display (host may have drained it). */
  onTurnDone?(sessionId: string): void;
  onUserTurn?(sessionId: string): void;
  onContextCompacted?(sessionId: string, notice: ContextCompactionNotice): void;
  notify(): void;
}

export interface AgentEventBridge {
  /** Registration promise (settles when listen resolves/rejects). */
  started: Promise<void>;
  /** Tear down the listener (idempotent; late registration self-unlistens). */
  dispose(): void;
}

export function startAgentEventBridge(deps: AgentEventDeps): AgentEventBridge {
  let unlistenFn: (() => void) | null = null;
  let disposed = false;
  const upsert = (sessionId: string, message: ChatMessage): void => {
    if (deps.isArchived(sessionId)) return;
    let list = deps.getThread(sessionId);
    // A persisted assistant segment supersedes the live reasoning
    // fragments for its round (ids `<reserved>-r<n>`, empty text):
    // drop any fragment whose streamed body this message carries,
    // so the same thought never renders twice.
    if (message.kind === 'assistant' && message.thoughtBody) {
      const body = message.thoughtBody;
      list = list.filter((m) => {
        if (m.kind !== 'assistant' || m.id === message.id || m.text.trim() !== '') return true;
        const frag = (m.thoughtBody ?? '').trim();
        return frag === '' || !(body.includes(frag.slice(0, 200)) || frag.includes(body.slice(0, 200)));
      });
    }
    let idx = list.findIndex((m) => m.id === message.id);
    if (idx < 0 && message.kind === 'user') {
      deps.onUserTurn?.(sessionId);
      idx = list.findIndex((m) =>
        m.kind === 'user' && m.id.endsWith('-local') && m.text === message.text);
    }
    if (idx >= 0) list[idx] = { ...message }; else list.push({ ...message });
    deps.setThread(sessionId, list);
  };
  const notifyTurn = (sessionId: string, failed: boolean) => {
    if (typeof window !== 'undefined' && !deps.isArchived(sessionId)) {
      window.dispatchEvent(new CustomEvent<AgentTurnNotice>(AGENT_TURN_NOTICE, { detail: { sessionId, failed } }));
    }
  };
  const handle = (payload: unknown): void => {
    if (disposed || deps.isDisposed() || !payload || typeof payload !== 'object') return;
    const ev = payload as AgentEventWire;
    switch (ev.type) {
      case 'message':
      case 'tool-update':
        if (ev.sessionId && ev.message && typeof ev.message === 'object') upsert(ev.sessionId, ev.message);
        break;
      case 'assistant-delta': {
        if (!ev.sessionId || !ev.messageId || deps.isArchived(ev.sessionId)) break;
        const list = deps.getThread(ev.sessionId);
        const idx = list.findIndex((m) => m.id === ev.messageId);
        const current = idx >= 0 ? list[idx] : undefined;
        if (current?.kind === 'assistant') list[idx] = { ...current, text: current.text + ev.text };
        else if (idx < 0) list.push({ kind: 'assistant', id: ev.messageId, text: ev.text });
        deps.setThread(ev.sessionId, list);
        break;
      }
      case 'reasoning-delta': {
        // Live provider reasoning for one round: append to that
        // round's thought body (creating its row if needed). The
        // persisted segment replaces these fragments on refetch.
        if (!ev.sessionId || !ev.messageId || deps.isArchived(ev.sessionId)) break;
        const list = deps.getThread(ev.sessionId);
        const idx = list.findIndex((m) => m.id === ev.messageId);
        const current = idx >= 0 ? list[idx] : undefined;
        if (current?.kind === 'assistant') {
          list[idx] = { ...current, thoughtBody: (current.thoughtBody ?? '') + ev.text };
        } else if (idx < 0) {
          list.push({ kind: 'assistant', id: ev.messageId, text: '', thoughtBody: ev.text });
        }
        deps.setThread(ev.sessionId, list);
        break;
      }
      case 'assistant-draft-reset': {
        if (!ev.sessionId || !ev.messageId || deps.isArchived(ev.sessionId)) break;
        const list = deps.getThread(ev.sessionId);
        const next = list.filter((message) => message.id !== ev.messageId);
        if (next.length !== list.length) deps.setThread(ev.sessionId, next);
        break;
      }
      case 'turn-error':
        if (ev.sessionId) notifyTurn(ev.sessionId, true);
        if (ev.sessionId) upsert(ev.sessionId, { kind: 'assistant', id: deps.nextLocalId('error'), text: String(ev.message ?? 'Agent turn failed') });
        break;
      case 'context-compacted':
        if (ev.sessionId && !deps.isArchived(ev.sessionId)) {
          deps.onContextCompacted?.(ev.sessionId, {
            olderTurns: ev.olderTurns, toolRounds: ev.toolRounds, carriedNotes: ev.carriedNotes,
          });
        }
        break;
      case 'turn-done':
        if (ev.sessionId) {
          deps.onTurnDone?.(ev.sessionId);
          if (ev.outcome === 'completed') notifyTurn(ev.sessionId, false);
        }
        break; // workedLabel only; content arrived via message/delta.
      case 'session-updated': void deps.refreshSessions(); break;
      default: break;
    }
    deps.notify();
  };
  const started = (async (): Promise<void> => {
    if (!deps.listen) return;
    try {
      const unlisten = await deps.listen(AGENT_EVENT, (event) => {
        const payload = (event as { payload?: unknown })?.payload ?? event;
        handle(payload);
      });
      if (disposed) { try { unlisten?.(); } catch { /* already gone */ } }
      else unlistenFn = typeof unlisten === 'function' ? unlisten : null;
    } catch { /* No event stream: send() refetch still converges the thread. */ }
  })();
  return {
    started,
    dispose() {
      if (disposed) return;
      disposed = true;
      try { unlistenFn?.(); } catch { /* already gone */ }
      unlistenFn = null;
      // Pending listen self-unlistens when it settles (disposed check).
    },
  };
}
