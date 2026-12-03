import { Channel, invoke } from '@tauri-apps/api/core';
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
  onText: (delta: string) => void,
): Promise<Turn> {
  signal.throwIfAborted();
  const requestId = crypto.randomUUID();
  let pending = '';
  let frame: number | undefined;
  let active = true;
  const text = new Channel<string>((delta) => {
    if (!active || signal.aborted) return;
    pending += delta;
    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (active && !signal.aborted && pending) onText(pending);
      pending = '';
    });
  });
  const stop = () => {
    void invoke('code_cancel_local_turn', { requestId }).catch(() => undefined);
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    const result = await invoke<Turn>('code_local_turn', {
      requestId,
      text,
      request: { model, messages, ...context },
    });
    signal.throwIfAborted();
    return result;
  } finally {
    active = false;
    if (frame !== undefined) cancelAnimationFrame(frame);
    signal.removeEventListener('abort', stop);
  }
}
