import { Channel, invoke } from '@tauri-apps/api/core';
import type { Turn } from './types';
import { modelTurns } from './trace';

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
  onText: (delta: string) => void,
): Promise<Turn> {
  signal.throwIfAborted();
  const requestId = crypto.randomUUID();
  const text = new Channel<string>((delta) => {
    if (!signal.aborted) onText(delta);
  });
  const stop = () => {
    void invoke('code_cancel_local_turn', { requestId }).catch(() => undefined);
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    const result = await invoke<Turn>('code_local_turn', {
      requestId,
      text,
      request: { model, messages: modelTurns(messages), ...context },
    });
    signal.throwIfAborted();
    return result;
  } finally {
    signal.removeEventListener('abort', stop);
  }
}
