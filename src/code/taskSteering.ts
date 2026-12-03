import type { Turn } from './types';
import { utf8Bytes } from './context/textLimits';

const MAX_FOLLOW_UP_BYTES = 20_000;

export function queuedFollowUp(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0') ||
      utf8Bytes(value) > MAX_FOLLOW_UP_BYTES) return;
  return value.trim();
}

export function addFollowUp(turns: Turn[], prompt: string, promptBytes: number): Turn[] {
  if (utf8Bytes(prompt) > promptBytes) {
    throw new Error('The queued follow-up is too large for the current model and project context.');
  }
  return [...turns, { role: 'user', content: prompt, calls: [], toolId: '' }];
}
