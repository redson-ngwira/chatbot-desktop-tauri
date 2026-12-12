// Activity rollup construction for the transcript: per-category
// parts ("explored 1 search", "Edited 2 files +48") assembled from
// real tool rows. Extracted from messageListModel for the
// file-size ratchet; the model re-exports the public names.
import type { ChatMessage } from '../app/data.ts';
import { countDiffStat, parseStat } from './diffStat.ts';

export type ToolChatMessage = Extract<ChatMessage, { kind: 'tool' }>;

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

/**
 * One category clause inside a rollup ("explored 1 search",
 * "Edited 2 files", "ran 1 command"). Exactly one of `clause`
 * (counted form) or `named` (single named target) carries the
 * object; `web`/`other` parts may carry neither (verb only).
 */
export interface ActivityPart {
  category: ToolCategory;
  tools: ToolChatMessage[];
  targets: ActivityTarget[];
  /** Past-tense verb ("Explored", "Ran", "Edited"). */
  verb: string;
  verbProgressive: string;
  /** Counted object text after the verb ("1 search", "2 files"). */
  clause: string;
  /** Single-target object rendered as its target (file button / mono command). */
  named?: ActivityTarget;
  statAdd: number;
  statDel: number;
}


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

const statNumbers = (stat: string | undefined): { add: number; del: number } | null => {
  const parsed = parseStat(stat);
  if (!parsed || (parsed.add === null && parsed.del === null)) return null;
  return {
    add: parsed.add ? Number.parseInt(parsed.add.slice(1), 10) : 0,
    del: parsed.del ? Number.parseInt(parsed.del.slice(1), 10) : 0,
  };
};

/**
 * Summed `+add −del` across a group's tools. The host-stamped stat
 * (full before/after counts) wins; the preview diff count is the
 * fallback for rows that carry a diff but no numeric stat.
 */
export function activityStat(tools: readonly ToolChatMessage[]): { add: number; del: number } {
  let add = 0;
  let del = 0;
  for (const tool of tools) {
    const numbers = statNumbers(tool.stat) ?? statNumbers(countDiffStat(tool.diff));
    if (numbers) { add += numbers.add; del += numbers.del; }
  }
  return { add, del };
}

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export function toActivityPart(
  category: ToolCategory,
  tools: ToolChatMessage[],
  multiCategory: boolean,
): ActivityPart {
  const targets = activityTargets(category, tools);
  const base = activityVerbs(category, tools, targets.length);
  const { add, del } = activityStat(tools);
  const part: ActivityPart = {
    category, tools, targets,
    verb: base.verb, verbProgressive: base.verbProgressive,
    clause: '', statAdd: add, statDel: del,
  };
  switch (category) {
    case 'edit':
      if (targets.length === 1) part.named = targets[0];
      else part.clause = counted(targets.length, 'file', 'files');
      break;
    case 'read': {
      const listing = tools.every((t) => ['list_files', 'glob'].includes((t.name ?? '').toLowerCase()));
      if (targets.length === 1) part.named = targets[0];
      else part.clause = listing
        ? counted(targets.length, 'directory', 'directories')
        : counted(targets.length, 'file', 'files');
      break;
    }
    case 'search':
      // Standalone: "Searched files <pattern>"; inside a mixed
      // exploration rollup Cursor folds it into "explored N search".
      if (!multiCategory && tools.length === 1 && targets.length === 1) {
        part.clause = 'files';
        part.named = targets[0];
      } else {
        if (multiCategory) { part.verb = 'Explored'; part.verbProgressive = 'Exploring'; }
        part.clause = counted(tools.length, 'search', 'searches');
      }
      break;
    case 'command':
      if (!multiCategory && tools.length === 1 && targets.length === 1) part.named = targets[0];
      else part.clause = counted(tools.length, 'command', 'commands');
      break;
    case 'task':
      if (targets.length === 1) part.named = targets[0];
      else part.clause = counted(tools.length, 'subagent', 'subagents');
      break;
    default:
      if (targets.length === 1) part.named = targets[0];
      else if (targets.length > 1) part.clause = counted(targets.length, 'item', 'items');
      break;
  }
  return part;
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * One part's header text. Settled: past verb + counted/named object
 * (`Explored 1 search`, `Edited 2 files`, `Searched files <pattern>`).
 * Live part: progressive verb + the running tool's own target
 * (`Running Inspect workspace contents`). Non-first parts lowercase
 * their verb mid-line; the live target of a root listing reads
 * "workspace root".
 */
export function activityPartLabel(part: ActivityPart, livePart: boolean, first: boolean): string {
  const verb = livePart ? part.verbProgressive : part.verb;
  const shown = first ? verb : lowerFirst(verb);
  if (livePart) {
    const last = part.tools[part.tools.length - 1];
    const target = last?.target;
    const named = target === '.' && part.category === 'read' ? 'workspace root' : target;
    return named ? `${shown} ${named}` : shown;
  }
  const object = part.clause && part.named
    ? `${part.clause} ${part.named.text}`
    : part.clause || part.named?.text || '';
  return object ? `${shown} ${object}` : shown;
}

