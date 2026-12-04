import { invoke } from '@tauri-apps/api/core';
import type { ClientRuntime } from '@workspace/chat-ui';
import { fromBase64, toBase64 } from './encoding';
import { request } from './request';

export async function callAPI<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await request(`/api${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(body.error || `The request failed (${response.status}).`);
  return body as T;
}

async function saveFile(name: string, data: Blob): Promise<void> {
  const bytes = new Uint8Array(await data.arrayBuffer());
  await invoke('save_file', { name, data: toBase64(bytes) });
}

export const tauriRuntime: ClientRuntime = {
  async request(path, options) {
    const response = await request(path, options);
    if (response.ok && path === '/api/auth/logout' && options?.method === 'POST') {
      window.dispatchEvent(new Event('redchats:account-changed'));
    }
    return response;
  },
  saveFile,
  async clipboardFiles() {
    const files = await invoke<{ name: string; data: string }[]>('clipboard_files');
    return files.map(({ name, data }) => new File([Uint8Array.from(fromBase64(data))], name));
  },
  openAppConnection: (origin, appId) => invoke('open_app_connection', { origin, appId }),
  reportError(message) {
    console.error(message);
    window.alert(message);
  },
};
