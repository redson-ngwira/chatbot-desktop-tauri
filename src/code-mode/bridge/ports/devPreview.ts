import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export interface DevPreview {
  sessionId: string;
  id: string;
  url: string;
}

export function onDevPreviewReady(callback: (preview: DevPreview) => void) {
  return listen<DevPreview>('code:dev-preview-ready', ({ payload }) => callback(payload));
}

export function devPreviewStatus(sessionId: string) {
  return invoke<DevPreview | null>('code_dev_preview_status', { sessionId });
}

export function stopDevPreview(preview: DevPreview) {
  return invoke<void>('code_stop_dev_preview', { id: preview.id, sessionId: preview.sessionId });
}

export function attachDevPreview(
  preview: DevPreview,
  args: { owner: string; project: string; previewId: string; expectedUrl: string },
) {
  return invoke<void>('code_attach_dev_preview', { id: preview.id, sessionId: preview.sessionId, ...args });
}
