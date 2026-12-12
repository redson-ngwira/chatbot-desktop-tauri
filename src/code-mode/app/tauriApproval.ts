// Agent command approvals remain in the host while a turn is suspended.
import type { TauriInvokeFn } from './tauriEnv.ts';

/** Mirror of Rust `redchats_protocol::PendingApproval` (camelCase wire). */
export interface AgentPendingApproval {
  callId: string;
  tool: string;
  kind: string;
  prompt: string;
  detail: string;
}

export type PendingApprovalDecision = 'once' | 'session' | 'sandbox-session' | 'decline';

interface ApprovalTurnResult {
  status?: string;
  pendingApproval?: AgentPendingApproval | null;
}

export interface ApprovalStore {
  /** Copy of the pending approval for a session, or null when none waits. */
  get(sessionId: string): AgentPendingApproval | null;
  /** Store (or clear, on null) one session's pending approval. */
  set(sessionId: string, approval: AgentPendingApproval | null): void;
  clear(sessionId: string): void;
  /** Re-key a pending approval from a temp session id to the host id. */
  reconcile(tempId: string, serverId: string): void;
  /** Capture a send result: needs_approval stores, anything else clears. */
  capture(sessionId: string, result: { status?: string; pendingApproval?: AgentPendingApproval | null } | null | undefined): void;
  /** Fetch the host getter; errors swallowed (degrades to "none"). */
  fetchFor(sessionId: string): Promise<void>;
  /** Resolve a decision by ID and continue inference on the original turn. */
  decide(sessionId: string, decision: PendingApprovalDecision): Promise<void>;
}

export interface ApprovalStoreDeps {
  invoke: TauriInvokeFn | undefined;
  /** True when the session is archived/disposed and reads must drop. */
  isDropped(sessionId: string): boolean;
  /** Refetch a session's thread (forced) after an execute. */
  refetch(sessionId: string, force: boolean): Promise<void>;
  notify(): void;
}

/** Normalise an agent_pending_approval wire value (bare or envelope). */
export function normalizePendingApproval(raw: unknown): AgentPendingApproval | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const candidate = (record.pendingApproval && typeof record.pendingApproval === 'object'
    ? record.pendingApproval : record) as Record<string, unknown>;
  const { callId, tool, kind, prompt, detail } = candidate;
  if (typeof callId !== 'string' || callId === '' || typeof tool !== 'string') return null;
  return {
    callId, tool,
    kind: typeof kind === 'string' ? kind : '',
    prompt: typeof prompt === 'string' ? prompt : `Run ${tool}?`,
    detail: typeof detail === 'string' ? detail : '',
  };
}

export function createApprovalStore(deps: ApprovalStoreDeps): ApprovalStore {
  const pendingApprovals = new Map<string, AgentPendingApproval>();
  const pendingByCallId = new Map<string, string>(); // callId -> sessionId (temp-id reconcile).
  const unindex = (sessionId: string): void => {
    const current = pendingApprovals.get(sessionId);
    if (current && pendingByCallId.get(current.callId) === sessionId) pendingByCallId.delete(current.callId);
  };
  const set = (sessionId: string, approval: AgentPendingApproval | null): void => {
    unindex(sessionId);
    if (approval === null) { pendingApprovals.delete(sessionId); return; }
    pendingApprovals.set(sessionId, { ...approval });
    pendingByCallId.set(approval.callId, sessionId);
  };
  const call = <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    if (!deps.invoke) return Promise.reject(new Error(`No Tauri invoke available for ${command}`));
    try { return Promise.resolve(deps.invoke<T>(command, args)); } catch (err) { return Promise.reject(err); }
  };
  return {
    get(sessionId) {
      const stored = pendingApprovals.get(sessionId);
      return stored ? { ...stored } : null;
    },
    set,
    clear(sessionId) { set(sessionId, null); },
    reconcile(tempId, serverId) {
      const pending = pendingApprovals.get(tempId);
      if (!pending) return;
      pendingApprovals.delete(tempId);
      pendingApprovals.set(serverId, pending);
      if (pendingByCallId.get(pending.callId) === tempId) pendingByCallId.set(pending.callId, serverId);
    },
    capture(sessionId, result) {
      if (result?.status === 'needs_approval' && result.pendingApproval) {
        set(sessionId, result.pendingApproval);
      } else {
        set(sessionId, null);
      }
    },
    async fetchFor(sessionId) {
      try {
        const raw = await call<unknown>('agent_pending_approval', { sessionId });
        if (deps.isDropped(sessionId)) return;
        set(sessionId, normalizePendingApproval(raw));
        deps.notify();
      } catch { /* Keep any locally stored entry; nothing fabricated. */ }
    },
    async decide(sessionId, decision) {
      const stored = pendingApprovals.get(sessionId);
      if (!stored) return;
      // Clear optimistically: the host command runs the whole resumed
      // turn before returning, so waiting for it leaves the card (and
      // its disabled buttons) on screen for the entire turn. A failed
      // decide re-syncs from the host getter below and the card
      // returns for retry; a renewed needs_approval re-sets it.
      set(sessionId, null);
      deps.notify();
      try {
        const result = await call<ApprovalTurnResult>('agent_decide_approval', {
          sessionId, callId: stored.callId, decision,
        });
        if (deps.isDropped(sessionId)) return;
        set(sessionId, result?.status === 'needs_approval' ? result.pendingApproval ?? null : null);
        await deps.refetch(sessionId, true);
        deps.notify();
      } catch (error) {
        // If the command was consumed and continuation failed, reload
        // the host state before offering any retry.
        await this.fetchFor(sessionId);
        await deps.refetch(sessionId, true);
        throw error;
      }
    },
  };
}
