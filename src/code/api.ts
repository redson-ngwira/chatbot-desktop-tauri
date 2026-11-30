import { Channel, invoke } from '@tauri-apps/api/core';
import type { CodeEvent, ToolCall } from './types';

export async function runTool(call: ToolCall): Promise<{ text: string; failed: boolean }> {
  let text = '';
  let error = '';
  const channel = new Channel<CodeEvent>((event) => {
    if (event.type === 'text') text = event.text;
    if (event.type === 'error') error = event.message;
  });
  await invoke('code_tool', { name: call.name, arguments: call.arguments, channel });
  return { text: error || text, failed: !!error };
}
