// Pure thread derivations (unit-tested beside the module).
// Screenshot basis (docs/ui-references/cursor-user/): the feedback
// timestamp ("Just now" / "1m ago" / "1h ago") renders only under the
// LAST assistant turn group — earlier groups show the vote/copy/fork
// icons with no time (23_04_00 vs 23_05_01, 00_43_24).
import type { ChatMessage } from '../app/data.ts';

/** Index of the last assistant message, or -1 when there is none. */
export function lastAssistantIndex(messages: ChatMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].kind === 'assistant') return i;
  }
  return -1;
}

/** Index of the last tool row, or -1 when there is none. While the
 * session is sending this is the one row that may honestly render
 * as running (toolCallState); older rows already settled. */
export function lastToolIndex(messages: ChatMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].kind === 'tool') return i;
  }
  return -1;
}

/**
 * Two-tone thought meta line ("Thought 2s" / "Thought briefly"):
 * the verb word renders in the muted tone, the remainder
 * (duration/qualifier) in the lighter one.
 */
export function splitThoughtLabel(label: string): { verb: string; rest: string } {
  const match = /^(\S+)\s*([\s\S]*)$/.exec(label.trim());
  if (!match) return { verb: '', rest: '' };
  return { verb: match[1], rest: match[2] ?? '' };
}
