import { invoke } from '@tauri-apps/api/core';
import type { Turn } from './types';

export interface LocalContext {
  directory: string;
  paths: string[];
  includeInstructions: boolean;
}

export async function localModelTurn(
  model: string,
  messages: Turn[],
  context: LocalContext,
  signal: AbortSignal,
): Promise<Turn> {
  signal.throwIfAborted();
  const requestId = crypto.randomUUID();
  const stop = () => {
    void invoke('code_cancel_local_turn', { requestId }).catch(() => undefined);
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    const result = await invoke<Turn>('code_local_turn', {
      requestId,
      request: { model, messages, ...context },
    });
    signal.throwIfAborted();
    return result;
  } finally {
    signal.removeEventListener('abort', stop);
  }
}
