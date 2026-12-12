// Pure thread derivations (unit-tested beside the module).
// Screenshot basis (docs/ui-references/cursor-user/): the feedback
// timestamp ("Just now" / "1m ago" / "1h ago") renders only under the
// LAST assistant turn group — earlier groups show the vote/copy/fork
// icons with no time (23_04_00 vs 23_05_01, 00_43_24).
import type { ChatMessage } from '../app/data.ts';
import {
  activityPartLabel, activityStat, activityTargets, activityVerbs, toActivityPart, toolRunCategory,
  type ActivityPart, type ActivityTarget, type ToolCategory, type ToolChatMessage,
} from './activityRollup.ts';

export { activityPartLabel, activityStat, activityTargets, activityVerbs, toolRunCategory };
export type { ActivityPart, ActivityTarget, ToolCategory, ToolChatMessage };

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
export type MessageListItem =
  | { kind: 'message'; index: number }
  | {
    kind: 'activity';
    id: string;
    indexes: number[];
    tools: ToolChatMessage[];
    /** Per-category clauses in first-seen order (the rollup parts). */
    parts: ActivityPart[];
    /** First part's category (compat for existing consumers). */
    category: ToolCategory;
    /** All parts' targets flattened (compat). */
    targets: ActivityTarget[];
    /** First part's verb pair (compat). */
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

function toActivityItem(indexes: number[], tools: ToolChatMessage[]): MessageListItem {
  // Split the run into per-category parts (first-seen category order,
  // same-category tools merge even if interleaved later).
  const order: ToolCategory[] = [];
  const byCategory = new Map<ToolCategory, ToolChatMessage[]>();
  for (const tool of tools) {
    const category = toolRunCategory(tool);
    if (!byCategory.has(category)) { byCategory.set(category, []); order.push(category); }
    byCategory.get(category)!.push(tool);
  }
  const parts = order.map((c) => toActivityPart(c, byCategory.get(c)!, order.length > 1));
  const { add, del } = activityStat(tools);
  return {
    kind: 'activity',
    id: `activity-${indexes[0]}`,
    indexes,
    tools,
    parts,
    category: parts[0]?.category ?? 'other',
    targets: parts.flatMap((p) => p.targets),
    verb: parts[0]?.verb ?? 'Ran',
    verbProgressive: parts[0]?.verbProgressive ?? 'Running',
    running: tools.some((t) => (t.stat ?? '').trim().toLowerCase() === 'running'),
    failed: tools.some((t) => (t.stat ?? '').trim().toLowerCase() === 'error' || (t.stat ?? '').trim().toLowerCase() === 'failed'),
    statAdd: add,
    statDel: del,
  };
}

/**
 * Group consecutive tool messages into ONE rollup line per run
 * between assistant segments — Cursor's counted grammar
 * (`Explored 1 search, ran 1 command`, settled; the live clause
 * names the running tool specifically). A non-tool message closes
 * the run. Single tools are lines too, never cards.
 */
export function groupToolRuns(messages: readonly ChatMessage[]): MessageListItem[] {
  const items: MessageListItem[] = [];
  let runIndexes: number[] = [];
  const flush = () => {
    if (runIndexes.length === 0) return;
    const tools = runIndexes.map((i) => messages[i] as ToolChatMessage);
    items.push(toActivityItem(runIndexes, tools));
    runIndexes = [];
  };
  messages.forEach((message, index) => {
    if (message.kind !== 'tool') {
      flush();
      items.push({ kind: 'message', index });
      return;
    }
    // Host plumbing calls render as their own segments instead
    // (ModeSwitch card / Build header): the tool row itself stays
    // in the transcript for gateway reconstruction but never as an
    // activity line (Cursor hides SwitchMode/TodoWrite likewise).
    const name = (message.name ?? '').toLowerCase();
    if (name === 'switch_mode' || name === 'todo_write') return;
    runIndexes.push(index);
  });
  flush();
  return items;
}
