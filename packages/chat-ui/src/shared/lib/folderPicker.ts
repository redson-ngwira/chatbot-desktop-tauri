import { isNativeClient } from './client';

const REQUEST = 'redchats:pick-folder';
const RESULT = 'redchats:folder-picked';

export interface FolderResult {
  requestId: string;
  path: string;
}

export function canPickFolder() {
  return isNativeClient();
}

export function requestFolder(): Promise<string | null> {
  return new Promise((resolve) => {
    if (!canPickFolder()) {
      resolve(null);
      return;
    }
    const requestId = `folder-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const handler = (event: Event) => {
      const result = (event as CustomEvent<FolderResult>).detail;
      if (result.requestId !== requestId) return;
      window.removeEventListener(RESULT, handler);
      resolve(result.path || null);
    };
    window.addEventListener(RESULT, handler);
    window.dispatchEvent(new CustomEvent<string>(REQUEST, { detail: requestId }));
  });
}

export function onFolderRequest(handler: (requestId: string) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<string>).detail);
  window.addEventListener(REQUEST, listener);
  return () => window.removeEventListener(REQUEST, listener);
}

export function publishFolderResult(result: FolderResult): void {
  window.dispatchEvent(new CustomEvent<FolderResult>(RESULT, { detail: result }));
}
