// Delegation port (B-U2; PLAN F18): wrappers over EXISTING
// commands only — no new command strings (B-U2/RP-U5/U6 ride the
// frozen surface additively):
//   - `code_begin_run` gains an additive descriptor/depth field
//     set; capability preflight happens host-side against the
//     RP-I1 payload at begin. Additive keys are omitted when
//     absent so a pre-F18 host build sees the frozen arg shape.
//   - `code_execution_capabilities` additive delegation facts.
//   - `code_worktrees` / `code_switch_worktree` additive run and
//     worktree-per-run fields (run records are extracted here;
//     absent fields yield empty lists, never fabricated runs).
//   - `code_end_run` is the per-agent stop seam: it returns the
//     host result verbatim; settlement ("stopped") is claimed
//     only when the registry record settles (S2-11), never here.
// Child tool calls ride the existing ticket path through the
// session send coordinator unchanged; no ticket wrappers are
// duplicated here. Additive field NAMES are the reconciliation
// surface with the Rust sibling (see shapes/delegation.ts).

import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type { AgentMode, EndRunResult, Permissions } from '../shapes/run.ts';
import type {
  DescriptorSnapshot,
  ExtendedBeginRunResult,
  ExtendedDelegationCapabilities,
  ExtendedWorktreeInfo,
  ExtendedWorktreeSwitchResult,
  RunRecord,
} from '../shapes/delegation.ts';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

/**
 * Begin one delegated (child) run. `descriptor` is the versioned
 * snapshot persisted for resume; `parentTaskId`/`depthFloor` are
 * the durable lineage facts the registry mirrors. All three are
 * additive and omitted when absent.
 */
export function codeBeginDelegatedRun(
  args: {
    account: string;
    root: string;
    mode: AgentMode;
    permissions?: Permissions;
    descriptor?: DescriptorSnapshot;
    parentTaskId?: string;
    depthFloor?: number;
  },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ExtendedBeginRunResult> {
  return invoke('code_begin_run', {
    account: args.account,
    root: args.root,
    mode: args.mode,
    permissions: args.permissions,
    ...(args.descriptor !== undefined ? { descriptor: args.descriptor } : {}),
    ...(args.parentTaskId !== undefined ? { parentTaskId: args.parentTaskId } : {}),
    ...(args.depthFloor !== undefined ? { depthFloor: args.depthFloor } : {}),
  });
}

/**
 * Delegation facts riding `code_execution_capabilities` (RP-I1
 * preflight payload plus additive caps/run snapshot). Absent
 * additive fields stay absent on the result type; callers treat
 * them as "not advertised", never as invented limits.
 */
export function codeDelegationCapabilities(
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ExtendedDelegationCapabilities> {
  return invoke('code_execution_capabilities', {});
}

/** Worktree entries with additive run fields riding `code_worktrees`. */
export function codeDelegatedWorktrees(
  args: { root: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ExtendedWorktreeInfo[]> {
  return invoke('code_worktrees', { root: args.root });
}

/**
 * Scheduler-supplied run records extracted from the additive
 * `code_worktrees` run fields. A host build without the additive
 * fields yields [], never runs invented client-side (T-09).
 */
export async function codeDelegatedRuns(
  args: { root: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<RunRecord[]> {
  const entries = await codeDelegatedWorktrees(args, invoke);
  return entries.flatMap((entry) => (entry.run !== undefined ? [entry.run] : []));
}

/** Switch worktree carrying the additive run field (B-U2). */
export function codeSwitchWorktreeForRun(
  args: { root: string; target: string; editorDirty?: boolean; runId?: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ExtendedWorktreeSwitchResult> {
  return invoke('code_switch_worktree', {
    root: args.root,
    target: args.target,
    editorDirty: args.editorDirty,
    ...(args.runId !== undefined ? { runId: args.runId } : {}),
  });
}

/**
 * Per-agent stop routed through the registry seam: ends the named
 * run host-side. The result is the host's `ended` facts only —
 * callers keep the Stopping… posture until the registry record
 * settles or disappears (S2-11; never "killed" on request).
 */
export function stopDelegatedRun(
  args: { runId: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<EndRunResult> {
  return invoke('code_end_run', { runId: args.runId });
}
