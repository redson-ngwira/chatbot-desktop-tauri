// Extensions port (B-U1; PLAN F17): wrappers over EXISTING commands
// only — no new command strings. Skills catalogue rides
// `code_project_context`; MCP descriptors surface via
// `code_execution_capabilities`; MCP calls ride the ticket path
// (`code_prepare_tool`/`code_execute_tool`) like every other tool.
// Checkpoints and ACP negotiation are host-internal/session-side
// (types in `shapes/extensions.ts`, consumers in session P8-8/D1-8)
// and intentionally have no port here. Secrets/env/OAuth for MCP
// servers stay Rust-side; nothing credential-shaped crosses here.

import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type {
  Decision,
  PrepareResult,
  ToolResult,
} from '../shapes/run.ts';
import type {
  ExtendedExecutionCapabilities,
  ExtendedProjectContext,
  McpServerDescriptor,
  RetiredSkill,
  SkillSummary,
} from '../shapes/extensions.ts';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

/** Skills slice of the extended `code_project_context` result. */
export interface SkillsCatalogueResult {
  skills: SkillSummary[];
  retiredSkills: RetiredSkill[];
}

/**
 * Fetch the extensions slice riding `code_project_context`.
 * Additive fields are optional on the wire: a host build without
 * the extension yields empty arrays, never a fabricated catalogue.
 */
export async function codeSkillsCatalogue(
  args: { root: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<SkillsCatalogueResult> {
  const context = await invoke<ExtendedProjectContext>('code_project_context', { root: args.root });
  return {
    skills: context.skills ?? [],
    retiredSkills: context.retiredSkills ?? [],
  };
}

/**
 * MCP server descriptors riding `code_execution_capabilities`
 * (facts only; descriptor presence grants nothing — calls still go
 * through tickets). Empty when the host advertises no servers.
 */
export async function codeMcpCatalogue(
  invoke: BridgeInvoke = defaultInvoke,
): Promise<McpServerDescriptor[]> {
  const capabilities = await invoke<ExtendedExecutionCapabilities>(
    'code_execution_capabilities',
    {},
  );
  return capabilities.mcpServers ?? [];
}

/**
 * Prepare one ticketed MCP call (`mcp__<server>__<tool>` names ride
 * the existing ticket path; the host classifies them Check-kind).
 */
export function prepareMcpTool(
  args: { id: string; name: string; arguments: unknown },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<PrepareResult> {
  return invoke('code_prepare_tool', { id: args.id, name: args.name, arguments: args.arguments });
}

/** Execute a prepared MCP ticket exactly once. */
export function executeMcpTool(
  args: { ticketId: string; decision?: Decision; declineReason?: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<ToolResult> {
  return invoke('code_execute_tool', {
    ticketId: args.ticketId,
    decision: args.decision,
    declineReason: args.declineReason,
  });
}
