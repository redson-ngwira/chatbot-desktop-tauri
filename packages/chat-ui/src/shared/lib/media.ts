import { clientFetch, isNativeClient } from './client';
import { api, post } from './api';
import type { Attachment } from '../types';
export async function uploadFile(
  file: File,
  signal?: AbortSignal,
  onProgress?: (percent: number) => void,
  mode: boolean | { folderId?: string } = false,
): Promise<Attachment> {
  const library = typeof mode === 'object';
  const path = library ? '/api/uploads?mode=library' : mode ? '/api/uploads?mode=work' : '/api/uploads';
  const form = new FormData();
  form.append('file', file);
  if (library && mode.folderId) form.append('folderId', mode.folderId);
  if (onProgress && !isNativeClient() && typeof XMLHttpRequest !== 'undefined') {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      let settled = false;
      const abort = () => xhr.abort();
      const finish = (error?: Error, value?: Attachment) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', abort);
        if (error) reject(error);
        else resolve(value!);
      };
      xhr.open('POST', path);
      xhr.withCredentials = true;
      xhr.timeout = 120000;
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
      };
      xhr.onload = () => {
        try {
          const value = JSON.parse(xhr.responseText);
          if (xhr.status < 200 || xhr.status >= 300)
            finish(new Error(value.error || 'Upload failed.'));
          else finish(undefined, value);
        } catch {
          finish(new Error('The upload server returned an unreadable response.'));
        }
      };
      xhr.onerror = () => finish(new Error('Upload connection failed. Retry when you are online.'));
      xhr.ontimeout = () => finish(new Error('Upload timed out. Retry or choose a smaller file.'));
      xhr.onabort = () => finish(new DOMException('Upload cancelled', 'AbortError'));
      if (signal?.aborted) {
        finish(new DOMException('Upload cancelled', 'AbortError'));
        return;
      }
      signal?.addEventListener('abort', abort, { once: true });
      xhr.send(form);
    });
  }
  const response = await clientFetch(path, {
    method: 'POST',
    body: form,
    credentials: 'same-origin',
    signal,
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Upload failed.');
  return body;
}
export async function transcribeFile(file: File, signal?: AbortSignal) {
  const attachment = await uploadFile(file, signal);
  const result = await api<{ text: string }>('/audio/transcribe', {
    ...post({ fileId: attachment.id }),
    signal,
  });
  return { attachment, text: result.text };
}
export function spokenText(text: string) {
  return text
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*_`>|]/g, '')
    .trim();
}
export async function speechURL(text: string, signal?: AbortSignal) {
  const input = spokenText(text);
  if (new TextEncoder().encode(input).length > 12000)
    throw new Error('This response is too long to read aloud. Ask for a shorter summary.');
  const response = await clientFetch('/api/audio/speech', {
    ...post({ text: input }),
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    signal,
  });
  if (!response.ok) {
    const body = await response.json();
    throw new Error(body.error || 'Speech generation failed.');
  }
  return URL.createObjectURL(await response.blob());
}

export async function transcribeRecording(blob: Blob, signal?: AbortSignal): Promise<string> {
  const extension = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
  const body = new FormData();
  body.append('file', new File([blob], `recording.${extension}`, { type: blob.type }));
  const response = await clientFetch('/api/audio/transcribe-recording', {
    method: 'POST',
    body,
    credentials: 'same-origin',
    signal,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Speech recognition failed.');
  return result.text;
}
