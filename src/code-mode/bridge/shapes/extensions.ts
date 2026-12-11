// Extensions wire types (B-U1; PLAN F17), mirroring
// `src-tauri/src/code/extensions/*` DTOs field-for-field via the
// `protocol.rs` re-export index (RP-A2 single home). No new command
// strings: the skills catalogue rides `code_project_context` as an
// additive shape extension, MCP descriptors surface via run results
// (`code_execution_capabilities` additive field), and MCP calls ride
// the ticket path (`code_prepare_tool`/`code_execute_tool`).

import type { ProjectContext } from './project.ts';
import type { ExecutionCapabilities } from './run.ts';

/** Discovery root a skill was found under (kebab-case wire names). */
export type SkillScope = 'project' | 'user' | 'bundled';

/**
 * Policy-as-data invocation flags. Listed != loadable: a skill may
 * be advertised here yet refuse model/user loads per these flags.
 */
export interface SkillPolicy {
  allowImplicitInvocation: boolean;
  modelInvocable: boolean;
  userInvocable: boolean;
}

/** One cheap advertised skill summary; bodies load on demand. */
export interface SkillSummary {
  name: string;
  description: string;
  path: string;
  scope: SkillScope;
  policy: SkillPolicy;
}

/** Retirement reasons (retire-loudly; never silent absence). */
export type RetiredSkillReason = 'removed' | 'non-invocable';

/** Explicit retirement entry in the next run snapshot. */
export interface RetiredSkill {
  name: string;
  path: string;
  reason: RetiredSkillReason;
}

/**
 * One MCP tool as advertised after a generation swap. The
 * `inputSchema` is the server's own JSON schema, passed through;
 * `timeoutMs` states the per-call timeout to the model plainly.
 */
export interface McpToolDescriptor {
  qualifiedName: string;
  serverId: string;
  tool: string;
  description: string;
  inputSchema: unknown;
  timeoutMs: number;
  generation: number;
}

/**
 * One MCP server's advertised surface. `generation: null` means no
 * generation has committed yet (generation-or-none swaps).
 */
export interface McpServerDescriptor {
  id: string;
  name: string;
  generation: number | null;
  tools: McpToolDescriptor[];
}

/** Internal typed checkpoint verdict (RP-U3 / P8-8). */
export type CheckpointResult =
  | { kind: 'continue' }
  | { kind: 'block'; reason: string }
  | { kind: 'addContext'; context: string };

/** Wire form of one folded checkpoint outcome. */
export interface HookCheckpointResult {
  kind: 'continue' | 'block' | 'addContext';
  reason?: string;
  context?: string;
}

/** Thread-kind axis (p6 pattern 1; session D1-8). */
export type ThreadKind = 'native' | 'external-acp' | 'terminal-pty';

/**
 * ACP capability-negotiation record. Omitted = unsupported; unknown
 * fields are preserved generically by consumers, never coerced.
 * Availability != approval != sandbox (p6 pattern 3).
 */
export interface AcpNegotiation {
  protocolVersion: string;
  agentCapabilities: unknown;
  clientCapabilities: unknown;
  unsupported: string[];
}

/**
 * Additive extensions shape riding `code_project_context` (B-U1):
 * folded into the existing run snapshot by the session consumer.
 */
export interface ExtensionsContext {
  skills: SkillSummary[];
  retiredSkills: RetiredSkill[];
  mcpServers: McpServerDescriptor[];
  acp?: AcpNegotiation;
}

/** One real folder row from `~/.redchats/` or `<root>/.redchats/`. */
export interface CustomizeFolderItem {
  name: string;
  description: string;
  body: string;
  path: string;
  scope: string;
}

/** Folder listings for Customize tabs (P0 `home_layout` DTO). */
export interface CustomizeLists {
  agents: CustomizeFolderItem[];
  commands: CustomizeFolderItem[];
  rules: CustomizeFolderItem[];
  hooks: CustomizeFolderItem[];
  plugins: CustomizeFolderItem[];
  plans: CustomizeFolderItem[];
  mcpNames: string[];
}

/** `code_project_context` result with the B-U1 additive extension. */
export interface ExtendedProjectContext extends ProjectContext {
  agents?: { name: string; description: string }[];
  skills?: SkillSummary[];
  retiredSkills?: RetiredSkill[];
  mcpServers?: McpServerDescriptor[];
  customize?: CustomizeLists;
  acp?: AcpNegotiation;
}

/** `code_execution_capabilities` with the MCP additive surface. */
export interface ExtendedExecutionCapabilities extends ExecutionCapabilities {
  mcpServers?: McpServerDescriptor[];
}
