// Project-context port for Settings surfaces (Customize + Marketplace).
// Composes EXISTING host commands only (`agent_current_dir` +
// `code_project_context`); the invoker is injectable for tests and
// host rejections propagate unchanged (no fabricated fallback data).
// Additive fields are optional on the wire: absent slices default to
// empty arrays, never invented entries.
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type { ExtendedProjectContext } from '../shapes/extensions.ts';
import type { CustomizeLists, McpServerDescriptor, SkillSummary } from '../shapes/extensions.ts';
import type { ProjectSource } from '../shapes/project.ts';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

/** Normalized `code_project_context` result at the current-directory root. */
export interface SettingsProjectContext {
  root: string;
  sources: ProjectSource[];
  notices: string[];
  skills: SkillSummary[];
  agents?: { name: string; description: string }[];
  mcpServers: McpServerDescriptor[];
  /** Real `~/.redchats` + `.redchats` folder listings (P0). */
  customize?: CustomizeLists;
}

/** Resolve the host root (`agent_current_dir` {}) and fetch its context. */
export async function fetchSettingsContext(
  invoke: BridgeInvoke = defaultInvoke,
): Promise<SettingsProjectContext> {
  const root = await invoke<string>('agent_current_dir', {});
  const context = await invoke<ExtendedProjectContext>('code_project_context', { root });
  return {
    root,
    sources: context.sources ?? [],
    notices: context.notices ?? [],
    skills: context.skills ?? [],
    ...(context.agents?.length ? { agents: context.agents } : {}),
    mcpServers: context.mcpServers ?? [],
    ...(context.customize ? { customize: context.customize } : {}),
  };
}
