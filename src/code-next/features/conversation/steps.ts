/**
 * Conversation grouping for Code mode (code-next, conversation slice).
 *
 * Pure functions only: a frozen-shape `Turn[]` transcript goes in, renderable
 * `Step[]` come out. Nothing here mutates its input, touches the DOM, or
 * imports anything.
 *
 * Frozen transcript shapes (see docs/code-rewrite-p0.md) are mirrored locally
 * as `TurnLike` / `ToolCallLike` so this slice does not depend on the old
 * `src/code` tree; the old `Turn` / `ToolCall` types are structurally
 * assignable to these.
 *
 * Grouping behaviour ported from the old transcript (taskActivity +
 * ChatMessage + ToolActivity):
 * - An assistant turn absorbs the consecutive `tool` turns that follow it;
 *   each of its `calls` is paired with the result whose `toolId` matches the
 *   call `id`. Tool results that follow an assistant turn but match no call
 *   are preserved as a following `tool-group` step instead of being dropped,
 *   so the transcript never dangles (u5 conversation-steering pattern).
 * - A `tool` turn that does not follow an assistant turn becomes part of a
 *   `tool-group` step (consecutive orphans are grouped together).
 * - Any role other than `user` / `tool` is treated as an assistant message,
 *   matching the old ChatMessage fallback.
 * - Assistant turns with empty text but tool calls are kept as steps: they
 *   carry the tools even though they render no text.
 *
 * State derivation mirrors the old `actionState`: a saved `trace.state`
 * (`failed` | `skipped` | `interrupted` | `succeeded`) wins, then the
 * `failed` flag, then live/approval/queued for calls with no result yet.
 * Durations come from `trace.durationMs` on tool results.
 */

/** One tool invocation as persisted in a transcript. */
export interface ToolCallLike {
  id: string;
  name: string;
  arguments: string;
}

/** Terminal state recorded on a tool-result turn. */
export type TurnTraceState = 'failed' | 'skipped' | 'interrupted' | 'succeeded';

export interface TurnTraceLike {
  state: TurnTraceState;
  durationMs?: number;
}

/** Frozen transcript turn shape, mirrored locally. */
export interface TurnLike {
  role: string;
  content: string;
  calls?: ToolCallLike[];
  toolId?: string;
  failed?: boolean;
  trace?: TurnTraceLike;
}

/** Live (in-flight) tool state, as needed to resolve unpaired calls. */
export interface LiveToolLike {
  callId: string;
  state: 'preparing' | 'approval' | 'running';
  output?: Partial<Record<'stdout' | 'stderr', string>>;
}

export interface GroupTurnsOptions {
  /** In-flight tool, if any; unpaired calls matching it take its state. */
  live?: LiveToolLike;
  /** Call id awaiting (recovered) approval; unpaired calls matching it are `approval`. */
  restoredCallId?: string;
}

/** Status of one tool call inside a step (old ToolActivity vocabulary). */
export type ToolStepStatus =
  | 'preparing'
  | 'approval'
  | 'running'
  | 'queued'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'interrupted';

/** Coarse status of a whole step, derived from its turn and tools. */
export type StepStatus = 'complete' | 'failed' | 'interrupted' | 'skipped' | 'pending';

export type ToolStepKind = 'read' | 'edit' | 'command' | 'other';

/** Short human description of a tool call, derived from its parsed arguments. */
export interface ToolCallDescription {
  kind: ToolStepKind;
  label: string;
  path?: string;
  scope?: string;
  summary?: string;
}

export interface ToolStep {
  /** Stable key: `${assistantTurnIndex}-${callPosition}` (old taskActivity). */
  key: string;
  call: ToolCallLike;
  /** Paired tool-result turn, when a result with a matching toolId was found. */
  result?: TurnLike;
  status: ToolStepStatus;
  label: string;
  kind: ToolStepKind;
  path?: string;
  scope?: string;
  summary?: string;
  /** `trace.durationMs` of the paired result, sanitized; when known. */
  durationMs?: number;
  /** Live stdout/stderr captured for an unpaired, in-flight call. */
  liveOutput?: { stdout?: string; stderr?: string };
}

/** One orphan / unmatched tool result inside a `tool-group` step. */
export interface ToolResultItem {
  key: string;
  turn: TurnLike;
  toolId?: string;
  content: string;
  status: StepStatus;
  durationMs?: number;
}

interface StepBase {
  /** Index of the first transcript turn belonging to this step. */
  index: number;
  /** Stable key, unique within one `groupTurns` result. */
  key: string;
  status: StepStatus;
  /** One-line collapsed summary (header / TOC title / collapsed group). */
  summary: string;
  /** Summed tool durations (or the turn's own trace duration); when known. */
  durationMs?: number;
}

export interface UserStep extends StepBase {
  kind: 'user';
  turn: TurnLike;
  text: string;
}

export interface AssistantStep extends StepBase {
  kind: 'assistant';
  turn: TurnLike;
  text: string;
  tools: ToolStep[];
}

export interface ToolGroupStep extends StepBase {
  kind: 'tool-group';
  turns: TurnLike[];
  results: ToolResultItem[];
}

export type Step = UserStep | AssistantStep | ToolGroupStep;

function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Valid persisted durations are finite and non-negative; anything else is unknown. */
function validDurationMs(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : undefined;
}

function sumDurations(values: readonly (number | undefined)[]): number | undefined {
  let total: number | undefined;
  for (const value of values) {
    const duration = validDurationMs(value);
    if (duration !== undefined) total = (total ?? 0) + duration;
  }
  return total;
}

/**
 * Collapse whitespace and truncate to one line for a summary / TOC title.
 * Truncation is display-only; callers keep the original text on the step.
 */
export function summarizeText(text: string, maxLength = 120): string {
  const limit = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : 120;
  const collapsed = asText(text).replace(/\s+/g, ' ').trim();
  if (collapsed.length <= limit) return collapsed;
  return `${collapsed.slice(0, limit).trimEnd()}…`;
}

/** Format a millisecond duration the way the old tool rows did (`42 ms`, `1.3s`). */
export function formatDurationMs(durationMs: number | undefined): string | undefined {
  const duration = validDurationMs(durationMs);
  if (duration === undefined) return undefined;
  return duration < 1000 ? `${duration} ms` : `${(duration / 1000).toFixed(1)}s`;
}

/** Pretty-print tool arguments JSON; fall back to the raw (possibly shortened) source. */
export function formatToolArguments(source: string): string {
  const raw = asText(source);
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function parseToolArguments(source: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(asText(source));
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // Saved transcripts may contain shortened tool arguments.
  }
  return {};
}

/** Describe a tool call for its row label, from its name and parsed arguments. */
export function describeToolCall(call: ToolCallLike): ToolCallDescription {
  const args = parseToolArguments(call.arguments);
  const path = typeof args.path === 'string' ? args.path : undefined;
  const file = path || 'project files';
  switch (call.name) {
    case 'list_files':
      return { kind: 'read', label: `List ${file}`, path };
    case 'read_file':
      return { kind: 'read', label: `Read ${file}`, path };
    case 'search_files':
      return {
        kind: 'read',
        label: `Search ${file}`,
        path,
        summary: typeof args.query === 'string' ? args.query : undefined,
      };
    case 'create_directory':
      return { kind: 'edit', label: `Create folder ${file}` };
    case 'write_file':
      return { kind: 'edit', label: `Propose ${file}`, path };
    case 'edit_file':
      return { kind: 'edit', label: `Edit ${file}`, path };
    case 'run_command':
    case 'run_project_check':
    case 'run_project_command': {
      const command = args.check || args.program;
      const tokens = Array.isArray(args.args)
        ? args.args.filter((token): token is string => typeof token === 'string')
        : [];
      return {
        kind: 'command',
        label: typeof command === 'string' ? `Run ${command}` : 'Run project command',
        scope: typeof args.directory === 'string' ? args.directory || 'Project root' : undefined,
        summary: tokens.length
          ? tokens.map((token) => (/\s/.test(token) ? JSON.stringify(token) : token)).join(' ')
          : undefined,
      };
    }
    default:
      return { kind: 'other', label: call.name.replace(/_/g, ' ') };
  }
}

/**
 * Resolve one call's status from its paired result (if any).
 * Mirrors the old `actionState`: saved trace state first, then the `failed`
 * flag, then live / approval / queued for calls with no result yet.
 */
export function resolveToolStatus(
  call: ToolCallLike,
  result: TurnLike | undefined,
  options: GroupTurnsOptions = {},
): ToolStepStatus {
  const saved = result?.trace?.state;
  if (saved === 'interrupted' || saved === 'skipped' || saved === 'failed' || saved === 'succeeded') {
    return saved;
  }
  if (result) return result.failed ? 'failed' : 'succeeded';
  if (options.live && call.id === options.live.callId) return options.live.state;
  if (options.restoredCallId !== undefined && call.id === options.restoredCallId) return 'approval';
  return 'queued';
}

function makeToolStep(
  key: string,
  call: ToolCallLike,
  result: TurnLike | undefined,
  options: GroupTurnsOptions,
): ToolStep {
  const description = describeToolCall(call);
  const liveOutput =
    !result && options.live && options.live.callId === call.id
      ? { stdout: options.live.output?.stdout, stderr: options.live.output?.stderr }
      : undefined;
  return {
    key,
    call,
    result,
    status: resolveToolStatus(call, result, options),
    label: description.label,
    kind: description.kind,
    path: description.path,
    scope: description.scope,
    summary: description.summary,
    durationMs: validDurationMs(result?.trace?.durationMs),
    liveOutput: liveOutput?.stdout || liveOutput?.stderr ? liveOutput : undefined,
  };
}

function assistantStepStatus(turn: TurnLike, tools: readonly ToolStep[]): StepStatus {
  if (turn.trace?.state === 'interrupted' || tools.some((tool) => tool.status === 'interrupted')) {
    return 'interrupted';
  }
  if (turn.failed || turn.trace?.state === 'failed' || tools.some((tool) => tool.status === 'failed')) {
    return 'failed';
  }
  const pendingStates: readonly ToolStepStatus[] = ['queued', 'preparing', 'approval', 'running'];
  if (tools.some((tool) => pendingStates.includes(tool.status))) return 'pending';
  if (turn.trace?.state === 'skipped') return 'skipped';
  if (tools.length > 0 && tools.every((tool) => tool.status === 'skipped')) return 'skipped';
  return 'complete';
}

function textStepStatus(turn: TurnLike): StepStatus {
  if (turn.trace?.state === 'interrupted') return 'interrupted';
  if (turn.failed || turn.trace?.state === 'failed') return 'failed';
  if (turn.trace?.state === 'skipped') return 'skipped';
  return 'complete';
}

function toolResultStatus(turn: TurnLike): StepStatus {
  switch (turn.trace?.state) {
    case 'interrupted':
      return 'interrupted';
    case 'failed':
      return 'failed';
    case 'skipped':
      return 'skipped';
    case 'succeeded':
      return 'complete';
    default:
      return turn.failed ? 'failed' : 'complete';
  }
}

function toolGroupStatus(results: readonly ToolResultItem[]): StepStatus {
  if (results.some((result) => result.status === 'interrupted')) return 'interrupted';
  if (results.some((result) => result.status === 'failed')) return 'failed';
  if (results.length > 0 && results.every((result) => result.status === 'skipped')) return 'skipped';
  return 'complete';
}

function countSuffix(count: number, singular: string, failed: number, interrupted: number): string {
  const base = `${count} ${singular}${count === 1 ? '' : 's'}`;
  const notes: string[] = [];
  if (failed > 0) notes.push(`${failed} failed`);
  if (interrupted > 0) notes.push(`${interrupted} interrupted`);
  return notes.length ? `${base} · ${notes.join(' · ')}` : base;
}

function makeToolGroupStep(entries: readonly { turn: TurnLike; index: number }[]): ToolGroupStep {
  const results: ToolResultItem[] = entries.map(({ turn, index }) => ({
    key: `tool-${index}`,
    turn,
    toolId: turn.toolId,
    content: asText(turn.content),
    status: toolResultStatus(turn),
    durationMs: validDurationMs(turn.trace?.durationMs),
  }));
  const failed = results.filter((result) => result.status === 'failed').length;
  const interrupted = results.filter((result) => result.status === 'interrupted').length;
  return {
    kind: 'tool-group',
    index: entries[0]?.index ?? 0,
    key: `tool-${entries[0]?.index ?? 0}`,
    status: toolGroupStatus(results),
    summary: countSuffix(results.length, 'tool result', failed, interrupted),
    durationMs: sumDurations(results.map((result) => result.durationMs)),
    turns: entries.map((entry) => entry.turn),
    results,
  };
}

/** DOM id for a step row; also the anchor a prompt TOC would jump to. */
export function stepDomId(step: Pick<Step, 'index'>): string {
  return `code-step-${step.index}`;
}

/**
 * Group a transcript into renderable steps. Pure: inputs are not mutated and
 * `turn` / `call` / `result` references on the steps point at the originals.
 */
export function groupTurns(
  turns: readonly TurnLike[],
  options: GroupTurnsOptions = {},
): Step[] {
  const steps: Step[] = [];

  for (let index = 0; index < turns.length; index++) {
    const turn = turns[index];
    if (!turn) continue;
    const text = asText(turn.content);

    if (turn.role === 'tool') {
      // Standalone tool result(s): group the consecutive run, keep every one.
      const entries: { turn: TurnLike; index: number }[] = [];
      let cursor = index;
      while (cursor < turns.length && turns[cursor]?.role === 'tool') {
        entries.push({ turn: turns[cursor], index: cursor });
        cursor++;
      }
      steps.push(makeToolGroupStep(entries));
      index = cursor - 1;
      continue;
    }

    if (turn.role === 'user') {
      steps.push({
        kind: 'user',
        index,
        key: `user-${index}`,
        status: textStepStatus(turn),
        summary: summarizeText(text) || 'User message',
        durationMs: validDurationMs(turn.trace?.durationMs),
        turn,
        text,
      });
      continue;
    }

    // Assistant turn (and any other role, per the old ChatMessage fallback):
    // absorb the consecutive tool results that follow it.
    const start = index;
    const consumed: { turn: TurnLike; index: number }[] = [];
    const resultsById = new Map<string, TurnLike>();
    while (turns[index + 1]?.role === 'tool') {
      const result = turns[++index];
      if (!result) break;
      consumed.push({ turn: result, index });
      // First result for an id wins; later duplicates stay unmatched below.
      if (result.toolId && !resultsById.has(result.toolId)) resultsById.set(result.toolId, result);
    }

    const calls = Array.isArray(turn.calls) ? turn.calls : [];
    const matchedResults = new Set<TurnLike>();
    const tools = calls.map((call, position) => {
      const result = resultsById.get(call.id);
      if (result) matchedResults.add(result);
      return makeToolStep(`${start}-${position}`, call, result, options);
    });

    const failedTools = tools.filter((tool) => tool.status === 'failed').length;
    const interruptedTools = tools.filter((tool) => tool.status === 'interrupted').length;
    const toolDuration = sumDurations(tools.map((tool) => tool.durationMs));
    steps.push({
      kind: 'assistant',
      index: start,
      key: `assistant-${start}`,
      status: assistantStepStatus(turn, tools),
      summary:
        tools.length > 0
          ? countSuffix(tools.length, 'tool call', failedTools, interruptedTools)
          : summarizeText(text) || 'Assistant message',
      durationMs: toolDuration ?? validDurationMs(turn.trace?.durationMs),
      turn,
      text,
      tools,
    });

    // Results that followed this assistant turn but paired with no call are
    // kept, in order, as the next step rather than dropped.
    const unmatched = consumed.filter((entry) => !matchedResults.has(entry.turn));
    if (unmatched.length > 0) steps.push(makeToolGroupStep(unmatched));
  }

  return steps;
}
