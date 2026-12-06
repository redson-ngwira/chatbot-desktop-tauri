import { clientFetch, isNativeClient, saveClientFile } from './client';
export class APIError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await clientFetch(`/api${path}`, {
    credentials: 'same-origin',
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new APIError(body.error || 'The request failed. Please try again.', response.status);
  return body as T;
}
export const post = (data: unknown): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(data),
});

export async function readEvents(
  response: Response,
  onEvent: (event: string, data: unknown) => void,
) {
  if (!response.body) throw new Error('Streaming is not supported in this browser.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let ended = false;
  const process = (frame: string) => {
    let event = 'message';
    const data: string[] = [];
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
    }
    if (data.length) {
      onEvent(event, JSON.parse(data.join('\n')));
      if (event === 'done') ended = true;
    }
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      buffer = buffer.replace(/\r\n/g, '\n');
      let boundary: number;
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        process(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
      }
      if (done) {
        if (buffer.trim()) process(buffer);
        break;
      }
    }
    if (!ended)
      throw new Error(
        'Connection interrupted. Your partial response may have been saved; reopen the chat or retry.',
      );
  } finally {
    reader.releaseLock();
  }
}

export function modelLabel(id: string) {
  return (id.split('/').pop() || id).replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
export async function downloadText(filename: string, text: string, type = 'text/markdown') {
  return downloadBlob(filename, new Blob([text], { type }));
}
export async function downloadBlob(filename: string, blob: Blob) {
  if (isNativeClient()) {
    await saveClientFile(filename, blob);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
