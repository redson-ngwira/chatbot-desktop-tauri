// Actuation port (B-U3; PLAN F20): browser + agent-PTY tool
// wrappers over the TICKET PATH ONLY (`code_prepare_tool` /
// `code_execute_tool` with new tool kinds). The model never
// calls `terminal_write` — that command is user-terminal only
// and is not referenced here. No new command strings exist
// (PLAN §1): preparation mints the single-use ticket and
// execution consumes it exactly once.
//
// Honest seam (reported, not papered over): the new tool kinds
// (`browser_action`, `agent_pty_*`) are not yet in the host
// execution catalogue (`code/execution/tools` parse/dispatch is
// a sibling-owned surface outside this folder), so `prepare`
// will refuse them as unknown tools until that wiring lands.
// This port therefore builds the exact ticket arguments and
// refuses anything off-enum CLIENT-side; it never invents a
// direct command, a JS path, or a pretend execution.

import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import {
  BROWSER_TOOL_NAME,
  isAgentPtyToolName,
  parseBrowserActionKind,
  type AgentPtyToolName,
  type BrowserAction,
} from '../shapes/actuation.ts';
import type { PrepareResult, ToolResult } from '../shapes/run.ts';
import { codeExecuteTool, codePrepareTool } from './runs.ts';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

/** Tool-call envelope for one browser action (ticket arguments). */
export function browserActionToolCall(action: BrowserAction): {
  name: typeof BROWSER_TOOL_NAME;
  arguments: { action: BrowserAction };
} {
  // Closed-enum re-check at the port boundary: an `evaluate`/
  // `run_code`/`hosted` spelling can never become ticket args.
  if (parseBrowserActionKind(action) === null) {
    throw new Error(
      'browser action kind is not in the closed enum (no evaluate/run_code, no hosted tier)',
    );
  }
  return { name: BROWSER_TOOL_NAME, arguments: { action } };
}

/** Prepare one browser action (mints a ticket; grants nothing). */
export function prepareBrowserAction(
  args: { callId: string; action: BrowserAction },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<PrepareResult> {
  const call = browserActionToolCall(args.action);
  return codePrepareTool(
    { id: args.callId, name: call.name, arguments: call.arguments },
    invoke,
  );
}

/** Execute one prepared browser ticket exactly once. */
export function executeBrowserAction(
  args: { ticketId: string; decision?: 'once' | 'always' | 'decline' | 'automatic'; declineReason?: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ToolResult> {
  return codeExecuteTool(args, invoke);
}

/** Tool-call envelope for one agent-PTY operation. */
export function agentPtyToolCall(
  tool: AgentPtyToolName,
  args: Record<string, unknown>,
): { name: AgentPtyToolName; arguments: Record<string, unknown> } {
  if (!isAgentPtyToolName(tool)) {
    throw new Error(`unknown agent PTY tool ${JSON.stringify(tool)}`);
  }
  return { name: tool, arguments: args };
}

/** Prepare one agent-PTY operation (mints a ticket). */
export function prepareAgentPtyTool(
  args: { callId: string; tool: AgentPtyToolName; arguments: Record<string, unknown> },
  invoke: BridgeInvoke = defaultInvoke,
) {
  const call = agentPtyToolCall(args.tool, args.arguments);
  return codePrepareTool({ id: args.callId, name: call.name, arguments: call.arguments }, invoke);
}

/** Execute one prepared agent-PTY ticket exactly once. */
export function executeAgentPtyTool(
  args: { ticketId: string; decision?: 'once' | 'always' | 'decline' | 'automatic'; declineReason?: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ToolResult> {
  return codeExecuteTool(args, invoke);
}
