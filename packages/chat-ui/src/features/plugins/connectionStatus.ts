import type { Plugin, PluginManifest } from './types';
export function connectionStatus(
  manifest: PluginManifest,
  installed?: Plugin,
  setupProblem?: string,
) {
  if (installed && !installed.enabled)
    return { label: 'Paused', tone: 'muted', hint: 'Enable this app to use it in chat.' };
  if (!manifest.connector)
    return installed
      ? { label: 'Ready', tone: 'ready', hint: 'Available in your conversations.' }
      : { label: 'Workflow', tone: 'muted', hint: 'No account connection needed.' };
  if (installed?.connection?.status === 'expired')
    return {
      label: 'Reconnect',
      tone: 'attention',
      hint: 'Authorization expired. Reconnect your account.',
    };
  if (installed?.connection?.status === 'connected') {
    if (!installed.connection.tools.length) {
      return { label: 'Connected', tone: 'attention', hint: 'Open settings to refresh available tools.' };
    }
    const count = installed.connection.tools.filter((tool) => tool.enabled).length;
    return count
      ? {
          label: 'Connected',
          tone: 'ready',
          hint: `${count} ${count === 1 ? 'tool' : 'tools'} enabled`,
        }
      : {
          label: 'Choose permissions',
          tone: 'attention',
          hint: 'Connected, but no tools are enabled yet.',
        };
  }
  if (setupProblem) return { label: 'Setup required', tone: 'attention', hint: setupProblem };
  return {
    label: 'Not connected',
    tone: 'muted',
    hint: installed
      ? 'Connect your account to enable tools.'
      : 'Connect your account to enable tools.',
  };
}
export function usablePlugin(plugin: Plugin) {
  return (
    plugin.enabled &&
    (!plugin.manifest.connector ||
      (plugin.connection?.status === 'connected' &&
        plugin.connection.tools.some((tool) => tool.enabled)))
  );
}
