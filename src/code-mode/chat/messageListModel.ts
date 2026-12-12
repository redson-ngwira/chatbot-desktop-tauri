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

export type ToolChatMessage = Extract<ChatMessage, { kind: 'tool' }>;

export type MessageListItem =
  | { kind: 'message'; index: number }
  | { kind: 'tool-group'; id: string; indexes: number[]; tools: ToolChatMessage[]; label: string };

type ToolCategory = 'read' | 'edit' | 'command' | 'search' | 'task' | 'other';

export function toolRunCategory(tool: ToolChatMessage): ToolCategory {
  const name = (tool.name ?? '').toLowerCase();
  if (name === 'read_file' || name === 'list_files') return 'read';
  if (name === 'write_file' || name === 'edit_file' || name === 'apply_patch') return 'edit';
  if (name === 'search_files' || name === 'grep' || name === 'code_search') return 'search';
  if (name === 'task' || name === 'subagent') return 'task';
  if (name.startsWith('run_') || name === 'shell' || name === 'terminal') return 'command';
  const verb = tool.verb.toLowerCase();
  if (verb.startsWith('read') || verb.startsWith('listed') || verb.startsWith('explored')) return 'read';
  if (verb.startsWith('wrote') || verb.startsWith('edited') || verb.startsWith('created')) return 'edit';
  if (verb.startsWith('searched') || verb.startsWith('grepped')) return 'search';
  if (verb.startsWith('ran')) return 'command';
  return 'other';
}

/** One-line summary for a collapsed run of consecutive tool rows. */
export function summarizeToolRun(tools: readonly ToolChatMessage[]): string {
  const paths = (cat: ToolCategory) =>
    new Set(tools.filter((t) => toolRunCategory(t) === cat).map((t) => t.target)).size;
  const count = (cat: ToolCategory) => tools.filter((t) => toolRunCategory(t) === cat).length;
  const parts: string[] = [];
  const files = paths('read');
  if (files > 0) parts.push(`Explored ${files} file${files === 1 ? '' : 's'}`);
  const edits = paths('edit');
  if (edits > 0) parts.push(`Edited ${edits} file${edits === 1 ? '' : 's'}`);
  const searches = count('search');
  if (searches > 0) parts.push(`ran ${searches} search${searches === 1 ? '' : 'es'}`);
  const commands = count('command');
  if (commands > 0) parts.push(`ran ${commands} command${commands === 1 ? '' : 's'}`);
  const tasks = count('task');
  if (tasks > 0) parts.push(`spawned ${tasks} subagent${tasks === 1 ? '' : 's'}`);
  if (parts.length === 0) return `${tools.length} tool call${tools.length === 1 ? '' : 's'}`;
  return parts.join(', ');
}

/** Collapse runs of ≥3 consecutive tool messages into one group item. */
export function groupToolRuns(messages: readonly ChatMessage[]): MessageListItem[] {
  const items: MessageListItem[] = [];
  let runStart = -1;
  const flush = (endExclusive: number) => {
    if (runStart === -1) return;
    const indexes = Array.from({ length: endExclusive - runStart }, (_, i) => runStart + i);
    if (indexes.length >= 3) {
      const tools = indexes.map((i) => messages[i] as ToolChatMessage);
      items.push({ kind: 'tool-group', id: `tools-${indexes[0]}`, indexes, tools, label: summarizeToolRun(tools) });
    } else {
      for (const index of indexes) items.push({ kind: 'message', index });
    }
    runStart = -1;
  };
  messages.forEach((message, index) => {
    if (message.kind === 'tool') {
      if (runStart === -1) runStart = index;
    } else {
      flush(index);
      items.push({ kind: 'message', index });
    }
  });
  flush(messages.length);
  return items;
}
