// Needs-approval store for the Tauri data source (extracted from
// tauriDataSource.ts for the size budget, mirroring tauriEnv.ts).
// Host: agent_send_message may end `needs_approval` with
// SendResult.pendingApproval (turns.rs SendResult); approving runs
// agent_execute_approved_shell {sessionId,command,cwd,decision:"once"}
// (tickets.rs:394 — that command accepts only "once"). Rejecting
// calls agent_clear_pending_approval {sessionId,callId,detail} so the
// host drops its stored approval; that call_id/detail validation is
// exact in Rust. agent_pending_approval {sessionId} is the getter for
// restart-surviving entries.
// The store is plain sync state; this module owns capture/clear/
// fetch/decide and reports through callbacks so the data source
// keeps its cache/notify wiring.
import type { ChatMessage } from './data.ts';
import type { TauriInvokeFn } from './tauriEnv.ts';

/** Mirror of Rust `redchats_protocol::PendingApproval` (camelCase wire). */
export interface AgentPendingApproval {
  callId: string;
  tool: string;
  kind: string;
  prompt: string;
  detail: string;
}

/**
 * Decision from the approval card. `once` maps to the host `Decision`
 * `once`; `decline` calls the host's explicit clear-pending command.
 */
export type PendingApprovalDecision = 'once' | 'decline';

interface ApprovedShellResult { status: string; output: string }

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
  /**
   * Apply a card decision. `once`: host execute with the stored
   * command (`detail` is the exact command the host surfaced,
   * turns.rs:185-209), then clear + refetch. `decline`: call
   * agent_clear_pending_approval with the exact callId/detail, then
   * clear locally and append the refused tool row.
   */
  decide(sessionId: string, decision: PendingApprovalDecision): Promise<void>;
}

export interface ApprovalStoreDeps {
  invoke: TauriInvokeFn | undefined;
  /** True when the session is archived/disposed and reads must drop. */
  isDropped(sessionId: string): boolean;
  /** Refetch a session's thread (forced) after an execute. */
  refetch(sessionId: string, force: boolean): Promise<void>;
  /** Append/upsert a local message (the decline row). */
  upsertMessage(sessionId: string, message: ChatMessage): void;
  nextLocalId(prefix: string): string;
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
      if (!stored) return; // Nothing pending: no host call, no fabrication.
      if (decision === 'once') {
        await call<ApprovedShellResult>('agent_execute_approved_shell', {
          sessionId, command: stored.detail, cwd: '', decision: 'once',
        });
        set(sessionId, null);
        await deps.refetch(sessionId, true);
        deps.notify();
        return;
      }
      // The host stores pending approvals in memory; clear that exact
      // approval first. A failed clear keeps the card for retry.
      await call('agent_clear_pending_approval', {
        sessionId, callId: stored.callId, detail: stored.detail,
      });
      set(sessionId, null);
      deps.upsertMessage(sessionId, {
        kind: 'tool',
        id: deps.nextLocalId('declined'),
        verb: 'Declined',
        target: stored.detail,
        stat: 'error',
        detail: 'Rejected: the command was not executed.',
      });
      deps.notify();
    },
  };
}
