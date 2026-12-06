/**
 * Conversation grouping for Code mode (code-next, conversation slice).
 *
 * Pure functions only: a frozen-shape `Turn[]` transcript goes in, renderable
 * `Step[]` come out. Nothing here mutates its input or touches the DOM;
 * types live in `stepsTypes.ts` and tool-call descriptions in
 * `describers.ts` (both re-exported below).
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

import {
  asText,
  describeToolCall,
  resolveToolStatus,
  sumDurations,
  summarizeText,
  validDurationMs,
} from './describers';
import type {
  GroupTurnsOptions,
  Step,
  StepStatus,
  ToolCallLike,
  ToolGroupStep,
  ToolResultItem,
  ToolStep,
  ToolStepStatus,
  TurnLike,
} from './stepsTypes';

export {
  describeToolCall,
  formatDurationMs,
  formatToolArguments,
  resolveToolStatus,
  summarizeText,
} from './describers';
export type {
  AssistantStep,
  GroupTurnsOptions,
  LiveToolLike,
  Step,
  StepStatus,
  ToolCallDescription,
  ToolCallLike,
  ToolGroupStep,
  ToolResultItem,
  ToolStep,
  ToolStepKind,
  ToolStepStatus,
  TurnLike,
  TurnTraceLike,
  TurnTraceState,
  UserStep,
} from './stepsTypes';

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
