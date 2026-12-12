// Pure thread derivations (unit-tested beside the module).
// Screenshot basis (docs/ui-references/cursor-user/): the feedback
// timestamp ("Just now" / "1m ago" / "1h ago") renders only under the
// LAST assistant turn group — earlier groups show the vote/copy/fork
// icons with no time (23_04_00 vs 23_05_01, 00_43_24).
import type { ChatMessage } from '../app/data.ts';
import { sumFileStats } from './diffStat.ts';

/** Index of the last assistant message, or -1 when there is none. */
export function lastAssistantIndex(messages: ChatMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].kind === 'assistant') return i;
  }
  return -1;
}

/**
 * Whether the assistant message at `index` is a completed reply —
 * the feedback row's home. Intermediate segments (followed by tool
 * rows, then more assistant text) never carry it; a reply ends when
 * the next non-tool message is a user/artifact row or the thread ends.
 */
export function isCompletedReply(messages: readonly ChatMessage[], index: number): boolean {
  if (messages[index]?.kind !== 'assistant') return false;
  for (let i = index + 1; i < messages.length; i += 1) {
    const kind = messages[i].kind;
    if (kind === 'tool') continue;
    return kind !== 'assistant';
  }
  return true;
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

/**
 * Cursor-style activity grammar (docs/ui-references/cursor-user/
 * INVENTORY-1..4 + the 2026-12-12 screenshots): consecutive tools of
 * one category render as ONE quiet line — verb, then its targets
 * inline as file/command chips — instead of a card per call. A
 * category change starts a new line (`Explored …`, `Searched …`,
 * `Ran …`), so a mixed batch reads as Cursor's stacked activity
 * rows. The line is present-tense while any of its tools is the
 * host's live `running` row and flips to past tense on completion.
 */
export type ToolCategory = 'read' | 'search' | 'edit' | 'command' | 'task' | 'web' | 'other';

export interface ActivityTarget {
  /** Display text (path, command, or query) exactly as reported. */
  text: string;
  /** Open path when it differs from display text (root listing). */
  path?: string;
  /** Owning tool (file chips resolve open actions from its name). */
  tool: ToolChatMessage;
  /** Chip flavor: file paths open, commands render mono, rest plain. */
  kind: 'file' | 'command' | 'text';
}

export type MessageListItem =
  | { kind: 'message'; index: number }
  | {
    kind: 'activity';
    id: string;
    indexes: number[];
    tools: ToolChatMessage[];
    category: ToolCategory;
    targets: ActivityTarget[];
    /** Past-tense verb ("Explored", "Ran"); `verbProgressive` while live. */
    verb: string;
    verbProgressive: string;
    /** Any tool carries the host `running` stat (live, not yet settled). */
    running: boolean;
    /** Any tool settled failed — the group opens so the error shows. */
    failed: boolean;
    /** Summed diff stat across the group, when any tool reports one. */
    statAdd: number;
    statDel: number;
  };

const READ_NAMES = new Set(['read_file', 'list_files', 'glob']);
const EDIT_NAMES = new Set(['write_file', 'edit_file', 'apply_patch', 'create_directory', 'make_directory']);
const SEARCH_NAMES = new Set(['search_files', 'grep', 'code_search', 'search']);
const COMMAND_NAMES = new Set(['shell', 'terminal']);
const WEB_NAME_PARTS = ['preview', 'web_search', 'web_fetch', 'browser'];

export function toolRunCategory(tool: ToolChatMessage): ToolCategory {
  const name = (tool.name ?? '').toLowerCase();
  if (READ_NAMES.has(name)) return 'read';
  if (EDIT_NAMES.has(name)) return 'edit';
  if (SEARCH_NAMES.has(name)) return 'search';
  if (name === 'task' || name === 'subagent') return 'task';
  if (COMMAND_NAMES.has(name) || name.startsWith('run_')) return 'command';
  if (WEB_NAME_PARTS.some((part) => name.includes(part))) return 'web';
  const verb = tool.verb.toLowerCase();
  if (verb.startsWith('read') || verb.startsWith('listed') || verb.startsWith('explored') || verb.startsWith('reading') || verb.startsWith('exploring') || verb.startsWith('listing')) return 'read';
  if (verb.startsWith('wrote') || verb.startsWith('edited') || verb.startsWith('created') || verb.startsWith('editing')) return 'edit';
  if (verb.startsWith('searched') || verb.startsWith('grepped') || verb.startsWith('searching')) return 'search';
  if (verb.startsWith('ran') || verb.startsWith('running')) return 'command';
  if (verb.startsWith('delegated') || verb.startsWith('delegating')) return 'task';
  if (verb.startsWith('inspected') || verb.startsWith('operated') || verb.startsWith('started') || verb.startsWith('inspecting')) return 'web';
  return 'other';
}

const WEB_PROGRESSIVE: Record<string, string> = {
  inspected: 'Inspecting',
  operated: 'Operating',
  started: 'Starting',
};

/** Verb pair for one activity group (past + live progressive). */
export function activityVerbs(
  category: ToolCategory,
  tools: readonly ToolChatMessage[],
  distinctTargets: number,
): { verb: string; verbProgressive: string } {
  const multi = tools.length > 1 || distinctTargets > 1;
  switch (category) {
    case 'read': {
      const listing = tools.every((t) => ['list_files', 'glob'].includes((t.name ?? '').toLowerCase()));
      if (listing) return { verb: 'Listed', verbProgressive: 'Listing' };
      return multi
        ? { verb: 'Explored', verbProgressive: 'Exploring' }
        : { verb: 'Read', verbProgressive: 'Reading' };
    }
    case 'search':
      return { verb: 'Searched', verbProgressive: 'Searching' };
    case 'edit':
      return { verb: 'Edited', verbProgressive: 'Editing' };
    case 'command':
      return { verb: 'Ran', verbProgressive: 'Running' };
    case 'task':
      return { verb: 'Delegated', verbProgressive: 'Delegating' };
    case 'web': {
      const verb = tools[0]?.verb ?? 'Inspected';
      return { verb, verbProgressive: WEB_PROGRESSIVE[verb.toLowerCase()] ?? verb };
    }
    default:
      return { verb: tools[0]?.verb ?? 'Ran', verbProgressive: tools[0]?.verb ?? 'Running' };
  }
}

/** Distinct display targets for one group, first-seen order kept. */
export function activityTargets(
  category: ToolCategory,
  tools: readonly ToolChatMessage[],
): ActivityTarget[] {
  const seen = new Set<string>();
  const targets: ActivityTarget[] = [];
  for (const tool of tools) {
    const raw = tool.target;
    if (!raw) continue;
    // A root listing reports "." — as a chip it reads as a stray dot;
    // name what it is instead (the workspace root it listed).
    const text = raw === '.' && category === 'read' ? 'workspace root' : raw;
    if (seen.has(text)) continue;
    seen.add(text);
    const kind = category === 'command'
      ? 'command'
      : category === 'read' || category === 'edit'
        ? 'file'
        : 'text';
    targets.push({ text, ...(text !== raw ? { path: raw } : {}), tool, kind });
  }
  return targets;
}

/** Summed `+add −del` across a group's tool stats (reported numbers only). */
export function activityStat(tools: readonly ToolChatMessage[]): { add: number; del: number } {
  const totals = sumFileStats(tools);
  return totals ? { add: totals.add, del: totals.del } : { add: 0, del: 0 };
}

function toActivityItem(
  indexes: number[],
  tools: ToolChatMessage[],
  category: ToolCategory,
): MessageListItem {
  const targets = activityTargets(category, tools);
  const { verb, verbProgressive } = activityVerbs(category, tools, targets.length);
  const { add, del } = activityStat(tools);
  return {
    kind: 'activity',
    id: `activity-${indexes[0]}`,
    indexes,
    tools,
    category,
    targets,
    verb,
    verbProgressive,
    running: tools.some((t) => (t.stat ?? '').trim().toLowerCase() === 'running'),
    failed: tools.some((t) => (t.stat ?? '').trim().toLowerCase() === 'error' || (t.stat ?? '').trim().toLowerCase() === 'failed'),
    statAdd: add,
    statDel: del,
  };
}

/**
 * Group consecutive tool messages into activity lines: a run of the
 * same category is one item; a category change (or any non-tool
 * message) closes the current line. Single tools are lines too —
 * Cursor renders `Read risk.py L1-162` as one quiet row, never a card.
 */
export function groupToolRuns(messages: readonly ChatMessage[]): MessageListItem[] {
  const items: MessageListItem[] = [];
  let runCategory: ToolCategory | null = null;
  let runIndexes: number[] = [];
  const flush = () => {
    if (runCategory === null || runIndexes.length === 0) return;
    const tools = runIndexes.map((i) => messages[i] as ToolChatMessage);
    items.push(toActivityItem(runIndexes, tools, runCategory));
    runCategory = null;
    runIndexes = [];
  };
  messages.forEach((message, index) => {
    if (message.kind !== 'tool') {
      flush();
      items.push({ kind: 'message', index });
      return;
    }
    const category = toolRunCategory(message);
    if (runCategory !== null && category !== runCategory) flush();
    runCategory = category;
    runIndexes.push(index);
  });
  flush();
  return items;
}
