/**
 * Typed Tauri bridge for Code mode — preview wrappers (split from
 * `api.ts` by domain; command names and argument shapes unchanged).
 */
import { invoke } from '@tauri-apps/api/core';
import type { Channel } from '@tauri-apps/api/core';
import type { OpenPreview, PageReport, PreviewAction, PreviewEvent } from './types';

/* ------------------------------------------------------------------ */
/* Preview (`preview/mod.rs`)                                          */
/* ------------------------------------------------------------------ */

export interface OpenPreviewInput {
  request: OpenPreview;
  events: Channel<PreviewEvent>;
}

/** `code_open_preview` */
export function openPreview(input: OpenPreviewInput): Promise<void> {
  const { request, events } = input;
  return invoke<void>('code_open_preview', { request, events });
}

/** `code_control_preview` */
export function controlPreview(id: string, action: PreviewAction): Promise<void> {
  return invoke<void>('code_control_preview', { id, action });
}

/** `code_inspect_preview` → `PageReport` */
export function inspectPreview(id: string): Promise<PageReport> {
  return invoke<PageReport>('code_inspect_preview', { id });
}

/** `code_close_preview` */
export function closePreview(id: string): Promise<void> {
  return invoke<void>('code_close_preview', { id });
}
