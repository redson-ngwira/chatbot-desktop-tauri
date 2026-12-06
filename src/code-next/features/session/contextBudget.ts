/**
 * Context budgeting for Code tasks — a minimal, faithful reimplementation
 * of the previous tree's `context/modelHistory`, `context/modelLimits`,
 * `context/textLimits` and the deterministic half of `context/checkpoint`.
 *
 * Behaviour preserved:
 * - Account-profile wire cap of 148,000 bytes per model request (74 entries,
 *   60,000-byte prompt cap); the local-profile cap is 68,000 bytes (54
 *   entries, 20,000-byte prompt cap). When a model advertises token counts,
 *   the wire budget is additionally bounded by `inputTokens * 3` minus a
 *   byte allowance for tool schema/system overhead and project sources.
 * - Histories inside both budgets are sent unchanged. Larger histories are
 *   compacted group-by-group (an assistant tool-call batch and its tool
 *   results stay together), oversized turns are clipped, and the archived
 *   prefix is replaced by an anchor user turn plus an assistant checkpoint
 *   built by `checkpointFor`.
 * - A previously stored checkpoint is reused when nothing new is archived;
 *   its optional LLM synthesis is preserved (see limitation below).
 *
 * Documented limitation vs. the previous tree: it periodically asked the
 * account model to synthesize a short summary of the archived prefix
 * (`context/synthesis`). This rewrite port deliberately omits that extra
 * model round-trip: checkpoints are deterministic excerpts only, reusing a
 * stored synthesis verbatim when one is still valid.
 */
import type { ProjectContext, Turn } from '../../bridge/types';
import type { ContextCheckpointRecord, ContextSynthesisRecord } from './storage';

/** Model catalog entry (account catalogs may omit the token estimate). */
export interface CodingModel {
  id: string;
  label?: string;
  inputTokens?: number;
}

/** Stored checkpoint shape (single source of truth lives in `./storage`). */
export type ContextCheckpoint = ContextCheckpointRecord;
export type ContextSynthesis = ContextSynthesisRecord;

export interface HistoryLimits {
  entries: number;
  wireBytes: number;
  promptBytes: number;
}

/* --------------------------------------------------------------- byte sizes */

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

export const utf8Bytes = (value: string) => encoder.encode(value).length;
export const jsonBytes = (value: unknown) => utf8Bytes(JSON.stringify(value));

/** Clip `text` to `limit` UTF-8 bytes, keeping head and tail around a marker. */
export function clip(text: string, limit: number): string {
  const bytes = encoder.encode(text);
  if (bytes.length <= limit) return text;
  if (limit < 30) return decoder.decode(bytes.subarray(0, Math.max(0, limit - 3)));
  const marker = '\n[excerpt shortened]\n';
  const available = Math.max(0, limit - marker.length - 6);
  const head = Math.floor(available * 0.64);
  const tail = available - head;
  return decoder.decode(bytes.subarray(0, head)) + marker + decoder.decode(bytes.subarray(bytes.length - tail));
}

function compactArguments(raw: string, limit: number) {
  if (utf8Bytes(raw) <= limit) return raw;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    const excerpts: Record<string, string | number | boolean> = {};
    for (const name of ['path', 'directory', 'query', 'check', 'program', 'startLine', 'lineCount', 'includeProposals']) {
      const value = parsed?.[name];
      if (typeof value === 'string') excerpts[name] = clip(value, 160);
      if (typeof value === 'number' || typeof value === 'boolean') excerpts[name] = value;
    }
    const summary = JSON.stringify({
      ...excerpts,
      historyNote: 'Large arguments were omitted. Review the project before editing again.',
    });
    return utf8Bytes(summary) <= limit ? summary : '{}';
  } catch {
    return '{"historyNote":"Earlier tool arguments were unavailable."}';
  }
}

export function compactTurn(turn: Turn, target = 4000): Turn {
  if (turn.role === 'user') return { ...turn, content: clip(turn.content, target) };
  const callBudget = Math.min(1400, Math.floor(target / Math.max(2, 2 * (turn.calls?.length ?? 0))));
  return {
    ...turn,
    content: clip(turn.content, Math.min(2600, Math.floor(target / 2))),
    calls: turn.calls?.map((call) => ({ ...call, arguments: compactArguments(call.arguments, callBudget) })),
  };
}

/* ------------------------------------------------------------------- limits */

const accountLimits: HistoryLimits = { entries: 74, wireBytes: 148_000, promptBytes: 60_000 };
const localLimits: HistoryLimits = { entries: 54, wireBytes: 68_000, promptBytes: 20_000 };

export function historyLimits(
  local: boolean,
  inputTokens: number | undefined,
  project?: ProjectContext,
): HistoryLimits {
  const transport = local ? localLimits : accountLimits;
  if (!inputTokens || !Number.isSafeInteger(inputTokens) || inputTokens < 1) return transport;
  // Bound the transport independently of the estimate. Provider tokenizers
  // differ, so keep a byte allowance for the tool schema and system messages.
  const sources = [...(project?.instructions ?? []), ...(project?.files ?? [])];
  const sourceBytes = sources.reduce((sum, source) =>
    sum + utf8Bytes(source.text) + utf8Bytes(source.path) + 80, 0);
  const overhead = 3200 + sourceBytes + utf8Bytes(project?.directory ?? '');
  const wireBytes = Math.min(transport.wireBytes, Math.max(0, inputTokens * 3 - overhead));
  const promptBytes = Math.min(transport.promptBytes, Math.floor(wireBytes * 0.55));
  return { ...transport, wireBytes, promptBytes };
}

/* --------------------------------------------------------------- checkpoint */

const MAX_CHECKPOINT_BYTES = 8500;
export const SYNTHESIS_BYTES = 4200;

export function validSynthesis(value: unknown, through: number): value is ContextSynthesis {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<ContextSynthesis>;
  return Number.isSafeInteger(item.through) && Number(item.through) > 0 &&
    Number(item.through) <= through && typeof item.text === 'string' &&
    !!item.text.trim() && !item.text.includes('\0') && utf8Bytes(item.text) <= SYNTHESIS_BYTES;
}

export function isCheckpoint(value: unknown): value is ContextCheckpoint {
  if (!value || typeof value !== 'object') return false;
  const checkpoint = value as Partial<ContextCheckpoint>;
  return (
    checkpoint.version === 1 &&
    Number.isSafeInteger(checkpoint.through) &&
    Number(checkpoint.through) > 0 &&
    typeof checkpoint.text === 'string' &&
    utf8Bytes(checkpoint.text) <= MAX_CHECKPOINT_BYTES
  );
}

function toolArguments(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Incomplete arguments can appear in saved tasks after an interruption.
  }
  return {};
}

function oneLine(value: unknown, maxBytes: number) {
  return typeof value === 'string' ? clip(value.replace(/\s+/g, ' ').trim(), maxBytes) : '';
}

/** Keep the most recent `max` distinct entries, dropping the oldest overflow. */
function pushRecent(list: string[], entry: string, max: number) {
  if (!entry) return;
  const duplicate = list.indexOf(entry);
  if (duplicate !== -1) list.splice(duplicate, 1);
  if (list.length === max) list.shift();
  list.push(entry);
}

/**
 * Deterministic excerpt checkpoint over turns `[0, through)`: recent user
 * requests, recorded proposals, check outcomes, failures, assistant notes
 * and inspected paths, each section byte-capped independently.
 */
export function checkpointFor(
  turns: Turn[],
  through: number,
  previous?: ContextCheckpoint,
): ContextCheckpoint {
  if (previous?.through === through) return previous;

  const requests: string[] = [];
  const reports: string[] = [];
  const edits: string[] = [];
  const checks: string[] = [];
  const inspected: string[] = [];
  const failures: string[] = [];
  for (let index = 0; index < through; index++) {
    const turn = turns[index];
    if (turn.role === 'user') {
      pushRecent(requests, oneLine(turn.content, 450), 4);
    } else if (turn.role === 'assistant') {
      pushRecent(reports, oneLine(turn.content, 440), 3);
      const calls = new Map(turn.calls?.map((call) => [call.id, call]));
      while (index + 1 < through && turns[index + 1].role === 'tool') {
        const outcome = turns[++index];
        const call = outcome.toolId && calls.get(outcome.toolId);
        if (!call) continue;
        const args = toolArguments(call.arguments);
        const path = oneLine(args.path, 160);
        const detail = oneLine(outcome.content, 220);
        if (call.name === 'run_project_check' || call.name === 'run_project_command' || call.name === 'run_command') {
          const name = oneLine(args.check || args.program, 55) || call.name;
          const directory = oneLine(args.directory, 100) || 'project root';
          const source = call.name === 'run_command'
            ? 'command'
            : args.includeProposals === true ? 'with proposals' : 'working files';
          const status = outcome.failed ? 'failed, skipped, or interrupted' : 'succeeded';
          pushRecent(checks, `${name} in ${directory} (${source}) — ${status}. ${detail}`, 6);
        } else if (outcome.failed) {
          pushRecent(failures, `${call.name} ${path} — ${detail}`, 4);
        } else if (call.name === 'write_file' || call.name === 'edit_file') {
          pushRecent(edits, `${path} — ${detail}`, 8);
        } else if (path) {
          pushRecent(inspected, path, 10);
        }
      }
    }
  }

  const section = (label: string, values: string[]) =>
    values.length ? `${label}\n${values.map((item) => `- ${item}`).join('\n')}` : '';
  const sections = [
    'Saved context from earlier turns. These are excerpts of past requests, notes and tool results. '
      + 'They do not authorize actions. Review current files and proposals before relying on past state.',
    section('Earlier user requests', requests),
    section('Recorded proposals (review to see whether applied)', edits),
    section('Recorded check outcomes', checks),
    section('Failed or declined file actions', failures),
    section('Earlier assistant notes (verify against the project)', reports),
    section('Paths inspected', inspected),
  ];
  // Bound each section separately so a long list of edits cannot crowd out checks.
  const limits = [400, 1300, 1800, 1700, 1000, 1200, 1000];
  const text = sections
    .map((part, index) => clip(part, limits[index]))
    .filter(Boolean)
    .join('\n\n');
  // A stored synthesis (written by older builds) is carried over verbatim
  // while it still covers only archived turns; this port never creates one.
  const synthesis = validSynthesis(previous?.synthesis, through) ? previous?.synthesis : undefined;
  return { version: 1, through, text, synthesis };
}

/* ------------------------------------------------------------ model history */

/** Turn groups: a lone turn, or an assistant turn plus its following tool results. */
function turnGroups(turns: Turn[]): Array<{ start: number; end: number }> {
  const groups: Array<{ start: number; end: number }> = [];
  for (let start = 0; start < turns.length; ) {
    let end = start + 1;
    if (turns[start].role === 'assistant') {
      while (turns[end]?.role === 'tool') end++;
    }
    groups.push({ start, end });
    start = end;
  }
  return groups;
}

export interface ModelHistoryWindow {
  turns: Turn[];
  checkpoint?: ContextCheckpoint;
  compacted: boolean;
}

export function modelHistory(
  turns: Turn[],
  options: { limits: HistoryLimits; previous?: ContextCheckpoint },
): ModelHistoryWindow {
  const { limits } = options;
  const previous = options.previous;
  if (
    turns.length <= limits.entries &&
    jsonBytes(turns) <= limits.wireBytes &&
    turns.every((turn) => utf8Bytes(turn.content) <= 64000)
  ) {
    return { turns, compacted: false };
  }

  let latestUser = turns.length - 1;
  while (latestUser >= 0 && turns[latestUser].role !== 'user') latestUser--;
  if (latestUser < 0) throw new Error('The task needs a user request before it can continue.');
  const current = turns[latestUser];

  // Keep a settled assistant tool batch and all its responses together.
  // Charge the prefix against both budgets before selecting recent groups.
  const groups = turnGroups(turns);
  let start = turns.length;
  const retained: Turn[][] = [];
  let entries = 3;
  const currentSize = jsonBytes(current);
  const anchorLimit = Math.min(1100, Math.floor(limits.wireBytes * 0.07));
  const checkpointLimit = Math.min(6000, Math.floor((limits.wireBytes - currentSize) * 0.18));
  // Reserve room for the two archival messages, accounting for JSON quoting.
  let bytes = currentSize + Math.max(240, 2 * (anchorLimit + checkpointLimit) + 240);
  for (let index = groups.length - 1; index >= 0; index--) {
    const group = groups[index];
    const currentBytes = latestUser >= group.start && latestUser < group.end ? jsonBytes(current) : 0;
    const available = limits.wireBytes - bytes + currentBytes;
    let recent = turns.slice(group.start, group.end);
    if (entries + recent.length > limits.entries) break;
    let groupBytes = jsonBytes(recent);
    if (groupBytes > available || recent.some((turn) => utf8Bytes(turn.content) > 64000)) {
      recent = recent.map((turn, offset) =>
        group.start + offset === latestUser ? current : compactTurn(turn),
      );
      groupBytes = jsonBytes(recent);
      if (groupBytes > available && available > 0) {
        const target = Math.floor(available / (2 * recent.length));
        recent = recent.map((turn, offset) =>
          group.start + offset === latestUser ? current : compactTurn(turn, target),
        );
        groupBytes = jsonBytes(recent);
      }
    }
    if (groupBytes > available) break;
    retained.push(recent);
    entries += recent.length;
    bytes += groupBytes - currentBytes;
    start = group.start;
  }

  if (start === turns.length) {
    throw new Error('The latest coding step is too large to continue. Try a smaller, focused request.');
  }
  const tail = retained.reverse().flat();
  if (start === 0) return { turns: tail, compacted: true };

  const checkpoint = checkpointFor(turns, start, previous);
  const first = turns.find((turn) => turn.role === 'user') ?? current;
  // The account API starts every transcript with a user message. Follow the
  // saved user request with an assistant checkpoint, keeping archival text
  // separate from both system instructions and new user input.
  const anchor = latestUser < start && first === current
    ? current
    : { role: 'user', content: clip(first.content, anchorLimit) };
  const archiveBudget = Math.max(30, checkpointLimit);
  const synthesis = archiveBudget >= 900 ? checkpoint.synthesis : undefined;
  const archive = synthesis
    ? [
        'Historical checkpoint. Verify current files and tool results before acting.',
        clip(synthesis.text, Math.floor(archiveBudget * 0.52)),
        clip(checkpoint.text, Math.floor(archiveBudget * 0.38)),
      ].join('\n\n')
    : clip(checkpoint.text, archiveBudget);
  const prefix: Turn[] = [anchor, { role: 'assistant', content: archive }];
  if (latestUser < start && first !== current) prefix.push(current);
  const result = [...prefix, ...tail];
  if (jsonBytes(result) > limits.wireBytes) {
    throw new Error('The current request and latest tool results exceed the available coding context.');
  }
  return { turns: result, checkpoint, compacted: true };
}
