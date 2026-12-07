// Runs & tool-execution wrappers (B-F1: 5 firm commands). The
// landed host commands are unary request/response (RP-G/H): the
// ticket lifecycle prepare -> decide -> execute is value-based and
// single-use Rust-side, so no `Channel` parameter exists on this
// surface to type here (B-F4's channel typing applies where the
// host actually streams; account-plane streaming stays in the
// runtime shim). Capability-fetch failures reject unchanged and
// surface through `faults.ts` codes (B-E2); wrapper return shapes
// never change. Run/call ids are caller-minted fresh per attempt
// where the host requires them (B-S2 reserve discipline).

import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type {
  AgentMode,
  BeginRunResult,
  Decision,
  EndRunResult,
  ExecutionCapabilities,
  Permissions,
  PrepareResult,
  ToolResult,
} from '../shapes/run.ts';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

export function codeBeginRun(
  args: {
    account: string;
    root: string;
    mode: AgentMode;
    permissions?: Permissions;
  },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<BeginRunResult> {
  return invoke('code_begin_run', {
    account: args.account,
    root: args.root,
    mode: args.mode,
    permissions: args.permissions,
  });
}

/** `arguments` is the model-facing JSON value for the named tool. */
export function codePrepareTool(
  args: { id: string; name: string; arguments: unknown },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<PrepareResult> {
  return invoke('code_prepare_tool', {
    id: args.id,
    name: args.name,
    arguments: args.arguments,
  });
}

/** Execute a prepared ticket exactly once (pass-by-value ticket id). */
export function codeExecuteTool(
  args: { ticketId: string; decision?: Decision; declineReason?: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ToolResult> {
  return invoke('code_execute_tool', {
    ticketId: args.ticketId,
    decision: args.decision,
    declineReason: args.declineReason,
  });
}

export function codeEndRun(
  args: { runId: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<EndRunResult> {
  return invoke('code_end_run', { runId: args.runId });
}

export function codeExecutionCapabilities(
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ExecutionCapabilities> {
  return invoke('code_execution_capabilities', {});
}
