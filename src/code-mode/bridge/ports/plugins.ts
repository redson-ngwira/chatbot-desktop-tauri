// Plugin + marketplace host wrappers (agent/plugins.rs).
// Installed plugins execute through the existing folder scanners
// (skills/agents/commands/rules/hooks under ~/.redchats/plugins).
import { invoke as tauriInvoke } from '@tauri-apps/api/core';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

export interface PluginComponents {
  skills: string[];
  agents: string[];
  commands: string[];
  rules: string[];
  hooks: boolean;
  mcp: boolean;
}

export interface PluginInfo {
  name: string;
  displayName: string | null;
  description: string;
  publisher: string;
  version: string;
  path: string;
  scope: string;
  origin: string;
  components: PluginComponents;
}

export interface MarketplaceEntry {
  name: string;
  description: string;
  version: string;
  source: string;
  category: string | null;
}

export interface MarketplaceInfo {
  name: string;
  path: string;
  scope: string;
  plugins: MarketplaceEntry[];
}

export type PluginScope = 'user' | 'project';

export function agentPluginList(root: string, invoke: BridgeInvoke = defaultInvoke): Promise<PluginInfo[]> {
  return invoke('agent_plugin_list', { root });
}

export function agentPluginRemove(root: string, path: string, invoke: BridgeInvoke = defaultInvoke): Promise<void> {
  return invoke('agent_plugin_remove', { root, path });
}

export function agentPluginInstallLocal(root: string, scope: PluginScope, invoke: BridgeInvoke = defaultInvoke): Promise<PluginInfo | null> {
  return invoke('agent_plugin_install_local', { root, scope });
}

export function agentPluginInstallGithub(root: string, scope: PluginScope, url: string, invoke: BridgeInvoke = defaultInvoke): Promise<PluginInfo> {
  return invoke('agent_plugin_install_github', { root, scope, url });
}

export function agentPluginInstallFromMarketplace(
  root: string, scope: PluginScope, marketplacePath: string, pluginName: string,
  invoke: BridgeInvoke = defaultInvoke,
): Promise<PluginInfo> {
  return invoke('agent_plugin_install_from_marketplace', {
    root, scope, marketplacePath, pluginName,
  });
}

export function agentMarketplaceList(root: string, invoke: BridgeInvoke = defaultInvoke): Promise<MarketplaceInfo[]> {
  return invoke('agent_marketplace_list', { root });
}

export function agentMarketplaceImportGithub(root: string, scope: PluginScope, url: string, invoke: BridgeInvoke = defaultInvoke): Promise<MarketplaceInfo> {
  return invoke('agent_marketplace_import_github', { root, scope, url });
}

export function agentMarketplaceImportDisk(root: string, scope: PluginScope, invoke: BridgeInvoke = defaultInvoke): Promise<MarketplaceInfo | null> {
  return invoke('agent_marketplace_import_disk', { root, scope });
}

export function agentMarketplaceCreate(root: string, scope: PluginScope, name: string, invoke: BridgeInvoke = defaultInvoke): Promise<MarketplaceInfo> {
  return invoke('agent_marketplace_create', { root, scope, name });
}
