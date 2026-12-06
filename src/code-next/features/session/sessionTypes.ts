/**
 * Shared session types for the Code rewrite (fresh implementation).
 *
 * Wire shapes come from the frozen bridge (`bridge/types.ts`) and the
 * persistence types from `./storage`; this module adds only the small
 * session-layer shapes the old hook exposed to the workspace shell
 * (live tool activity, plan records, task summaries).
 */
import type { AgentMode as BridgeAgentMode } from '../../bridge/types';
import type { PendingApprovalRecord } from './storage';

/** Agent mode of a coding task. Mirrors the bridge `AgentMode` exactly. */
export type AgentMode = BridgeAgentMode;

/** A plan awaiting approval, produced in plan mode and implemented in build. */
export interface CodePlan {
  text: string;
  approved: boolean;
}

/** Pending-approval marker persisted on a task while a tool awaits a decision. */
export type PendingApproval = PendingApprovalRecord;

/** Live activity for the tool call currently being prepared/approved/run. */
export interface LiveTool {
  callId: string;
  state: 'preparing' | 'approval' | 'running';
  output?: Partial<Record<OutputStream, string>>;
}

export type OutputStream = 'stdout' | 'stderr';

/** Task-list entry as exposed to the rail/shell (title derived, not stored). */
export interface SessionTaskSummary {
  id: string;
  title: string;
  pending: boolean;
}

/**
 * Parameters of `useCodeSessionNext`, in the same positional order as the
 * previous tree's `useCodeSession` so the shell can swap hooks directly:
 * scope (from `./storage` `taskScope`), account, folder, model catalog,
 * project-context support, execution capabilities, local-profile flag, and
 * the changed/error callbacks.
 */
export type UseCodeSessionNextParams = readonly [
  scope: string,
  accountId: string,
  projectRoot: string,
  catalog: readonly { id: string; inputTokens?: number }[],
  supportsContext: boolean,
  execution: import('../../bridge/types').ExecutionCapabilities,
  local: boolean,
  onChanged: () => void,
  onError: (value: string) => void,
];
