import { clientFetch } from '../../shared/lib/client';
import { api, post } from '../../shared/lib/api';
import type {
  CredentialField,
  Plugin,
  PluginDirectory,
  PluginManifest,
  PluginAction,
  RemoteTool,
} from './types';
export const pluginAPI = {
  preferences: (readPolicy: 'ask' | 'tool' | 'read', revision: number) =>
    api('/apps/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ readPolicy, revision }),
    }),
  async preview(file: File) {
    const form = new FormData();
    form.append('file', file);
    const response = await clientFetch('/api/apps/import', {
      method: 'POST',
      credentials: 'same-origin',
      body: form,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'The app file could not be read.');
    return data as PluginManifest;
  },
  directory: (signal?: AbortSignal) => api<PluginDirectory>('/apps', { signal }),
  connection: (id: string, signal: AbortSignal) => api<Plugin>(`/apps/${encodeURIComponent(id)}`, { signal }),
  install: (catalogSlug: string) => api<Plugin>('/apps/install', post({ catalogSlug })),
  import: (manifest: PluginManifest) => api<Plugin>('/apps/install', post({ manifest })),
  updateManifest: (plugin: Plugin, manifest: PluginManifest) =>
    api<Plugin>(`/apps/${plugin.id}/manifest`, {
      method: 'PATCH',
      body: JSON.stringify({ revision: plugin.revision, manifest }),
    }),
  update: (plugin: Plugin, enabled: boolean, automatic: boolean) =>
    api<Plugin>(`/apps/${plugin.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ revision: plugin.revision, enabled, automatic }),
    }),
  remove: (plugin: Plugin) =>
    api(`/apps/${plugin.id}`, {
      method: 'DELETE',
      body: JSON.stringify({ revision: plugin.revision }),
    }),
  connect: (id: string, token: string) => api<Plugin>(`/apps/${id}/connect`, post({ token })),
  credentialFields: (id: string, signal: AbortSignal) =>
    api<CredentialField[]>(`/apps/${id}/credential-fields`, { signal }),
  connectCredentials: (id: string, credentials: Record<string, string>) =>
    api<Plugin>(`/apps/${id}/connect`, post({ credentials })),
  refresh: (id: string) => api<Plugin>(`/apps/${id}/refresh`, post({})),
  disconnect: (plugin: Plugin) =>
    api(`/apps/${plugin.id}/disconnect`, post({ revision: plugin.connection?.revision })),
  tools: (plugin: Plugin, tools: RemoteTool[]) =>
    api<Plugin>(
      `/apps/${plugin.id}/tools`,
      post({
        revision: plugin.connection?.revision,
        tools: tools.map(({ name, enabled, autoRead }) => ({ name, enabled, autoRead })),
      }),
    ),
  oauth: (id: string) => api<{ authorizationUrl: string }>(`/apps/${id}/oauth`, post({})),
  actions: (conversationId: string, signal?: AbortSignal) =>
    api<PluginAction[]>(`/apps/actions?conversationId=${encodeURIComponent(conversationId)}`, {
      signal,
    }),
  decide: (id: string, decision: 'approve' | 'reject') =>
    api<PluginAction>(`/apps/actions/${id}/decision`, post({ decision })),
};
