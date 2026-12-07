// Grouped-step model + tool describers (C-01…C-08, C-46 fold, C-49,
// C-51; PLAN F6-T1 pure steps/describers — one merged pure module
// instead of the PLAN's two named files, counted as a deviation).
// Presentation derivations only: run truth stays session-owned
// (turns + trace), committed entries are never mutated here, and
// unknown tools/statuses are preserved raw, never coerced (G-62).
import type { SessionTurn } from '../session/record/schema.ts';
import {
  SEARCH_PROGRAMS, describeToolCall, firstStringField, formatDuration,
  parseArgsObject, parseResultContent, toolKindOf,
} from './describers.ts';

export { describeToolCall, formatDuration, parseArgsObject, relativePath, toolKindOf } from './describers.ts';

export type ToolRowState =
  | 'pending' | 'running' | 'success' | 'error' | 'denied' | 'cancelled'
  | 'unknown' | 'interrupted' | 'skipped' | 'informational';

/** Host live-feed row (session onLiveOutput seam; not a stored turn). */
export interface LiveToolCall {
  id: string; name: string; arguments: string;
  status?: string; output?: string;
  startedAtMs?: number; finishedAtMs?: number;
  trace?: Readonly<Record<string, unknown>>;
}

export interface ToolRowModel {
  key: string; callId: string; name: string;
  kind: 'read' | 'edit' | 'check' | 'unknown';
  state: ToolRowState; stateLabel: string;
  summary: string; argsSummary: string;
  path?: string; singlePath: boolean;
  bodyKind: 'terminal' | 'read' | 'edit' | 'generic';
  body: string; stdout?: string; stderr?: string;
  intended?: string; applied?: string;
  exitCode?: number | null; informational: boolean;
  orphan: boolean; interrupted: boolean; unknownTool: boolean;
  unknownStatus?: string;
  durationMs?: number; durationLabel?: string;
  approvalOutcome?: string; rawPayload: string;
  hasContent: boolean;
}

export interface StepModel {
  key: string; turnIndex: number;
  kind: 'user' | 'assistant' | 'orphan';
  text: string; turnId?: string;
  /** Backend reasoning echo (C-30/B-C15); absent = no Think row. */
  reasoning?: string;
  tools: ToolRowModel[]; failed: boolean;
  interrupted: boolean; steered: boolean;
}

export type ToolGroup =
  | { kind: 'exploring'; key: string; tools: ToolRowModel[] }
  | { kind: 'single'; key: string; tool: ToolRowModel };

function buildToolModel(
  callId: string, name: string, argsText: string,
  result: SessionTurn | undefined, live: LiveToolCall | undefined,
  opts: { root?: string; orphan?: boolean },
): ToolRowModel {
  const kind = toolKindOf(name);
  const desc = describeToolCall(name, argsText, opts.root);
  const trace = (result?.trace ?? live?.trace ?? {}) as Record<string, unknown>;
  const traceState = typeof trace.state === 'string' ? trace.state : undefined;
  const outcome = typeof trace.outcome === 'string' ? trace.outcome : undefined;
  const parsed = result !== undefined ? parseResultContent(result.content) : parseResultContent(live?.output ?? '');
  const body = result?.content ?? live?.output ?? '';
  const isSearchExit = parsed.exitCode === 1 &&
    (name === 'search_files' || name === 'project_matches' ||
      (parsed.program !== undefined && SEARCH_PROGRAMS.has(parsed.program)));
  let state: ToolRowState; let stateLabel: string;
  let unknownStatus: string | undefined;
  if (traceState === 'interrupted') { state = 'interrupted'; stateLabel = 'Interrupted'; }
  else if (traceState === 'skipped') { state = 'skipped'; stateLabel = 'Skipped'; }
  else if (traceState === 'cancelled' || outcome === 'cancelled') { state = 'cancelled'; stateLabel = 'Cancelled'; }
  else if (outcome === 'declined' || outcome === 'forbidden' || traceState === 'refused-denied') {
    state = 'denied'; stateLabel = outcome === 'forbidden' ? 'Forbidden' : 'Denied';
  } else if (isSearchExit) { state = 'informational'; stateLabel = 'No matches (exit 1)'; }
  else if (result !== undefined) {
    if (result.failed === true || traceState === 'failed' || traceState === 'refused') {
      state = 'error'; stateLabel = traceState === 'refused' ? 'Refused' : 'Failed';
    } else { state = 'success'; stateLabel = 'Done'; }
  } else if (live !== undefined) {
    if (live.status === undefined || live.status === 'running') { state = 'running'; stateLabel = 'Running'; }
    else if (live.status === 'settled') { state = 'success'; stateLabel = 'Done'; }
    else if (live.status === 'pending') { state = 'pending'; stateLabel = 'Pending'; }
    else { state = 'unknown'; unknownStatus = live.status; stateLabel = `Unknown state (${live.status})`; }
  } else { state = 'pending'; stateLabel = 'Pending'; }
  // Failure semantics (C-03): errors replace the summary, args move to body.
  const failureLine = (state === 'error' || state === 'denied') && body.trim() !== ''
    ? (body.split('\n').find((l) => l.trim() !== '') ?? '').trim() : undefined;
  const durationMs = result !== undefined && result.startedAtMs !== undefined && result.finishedAtMs !== undefined
    ? result.finishedAtMs - result.startedAtMs
    : live?.startedAtMs !== undefined && live?.finishedAtMs !== undefined
      ? live.finishedAtMs - live.startedAtMs : undefined;
  const intended = kind === 'edit'
    ? firstStringField(desc.args, ['content', 'text', 'after', 'newText'])
    : undefined;
  const applied = kind === 'edit'
    ? firstStringField(parseArgsObject(body), ['content', 'text', 'applied']) ?? (body !== '' ? body : undefined)
    : undefined;
  const rawPayload = JSON.stringify({
    name, arguments: argsText,
    ...(result !== undefined ? { result: result.content, trace: result.trace } : {}),
    ...(live?.status !== undefined ? { liveStatus: live.status } : {}),
  });
  const argsSummary = argsText.trim() === '' ? '' : argsText;
  const model: ToolRowModel = {
    key: `${callId}`, callId, name, kind, state, stateLabel,
    summary: failureLine ?? desc.summary,
    argsSummary: failureLine !== undefined ? argsSummary : argsSummary,
    ...(desc.path !== undefined ? { path: desc.path } : {}),
    singlePath: desc.path !== undefined,
    bodyKind: kind === 'check' ? 'terminal' : kind === 'read' ? 'read' : kind === 'edit' ? 'edit' : 'generic',
    body,
    ...(parsed.stdout !== undefined ? { stdout: parsed.stdout } : {}),
    ...(parsed.stderr !== undefined ? { stderr: parsed.stderr } : {}),
    ...(intended !== undefined ? { intended } : {}),
    ...(applied !== undefined ? { applied } : {}),
    exitCode: parsed.exitCode ?? null,
    informational: state === 'informational',
    orphan: opts.orphan === true,
    interrupted: state === 'interrupted',
    unknownTool: kind === 'unknown',
    ...(unknownStatus !== undefined ? { unknownStatus } : {}),
    ...(durationMs !== undefined ? { durationMs, durationLabel: formatDuration(durationMs) } : {}),
    ...(outcome !== undefined ? { approvalOutcome: outcome } : {}),
    rawPayload,
    hasContent: body.trim() !== '' || argsSummary !== '' || parsed.stderr !== undefined,
  };
  return model;
}

export interface BuildStepsOptions {
  root?: string; busy?: boolean;
  live?: readonly LiveToolCall[];
  steeredTurnIds?: ReadonlySet<string>;
}

/** Pure grouping (C-01/C-03/C-06/C-48/C-51): committed steps only. */
export function buildSteps(
  turns: readonly SessionTurn[], opts: BuildStepsOptions = {},
): StepModel[] {
  const liveById = new Map((opts.live ?? []).map((l) => [l.id, l]));
  const callIds = new Set<string>();
  const resultById = new Map<string, SessionTurn>();
  for (const t of turns) {
    for (const c of t.calls ?? []) callIds.add(c.id);
    if (t.role === 'tool' && t.toolId !== undefined && !resultById.has(t.toolId)) {
      resultById.set(t.toolId, t);
    }
  }
  const steps: StepModel[] = [];
  turns.forEach((turn, turnIndex) => {
    const steered = (turn.id !== undefined && opts.steeredTurnIds?.has(turn.id)) ||
      turn.trace?.state === 'steering' || turn.trace?.state === 'steer';
    if (turn.role === 'user') {
      steps.push({
        key: `turn-${turnIndex}`, turnIndex, kind: 'user', text: turn.content,
        ...(turn.id !== undefined ? { turnId: turn.id } : {}),
        tools: [], failed: turn.failed === true, interrupted: false, steered,
      });
      return;
    }
    if (turn.role === 'assistant') {
      const tools = (turn.calls ?? []).map((c) => buildToolModel(
        c.id, c.name, c.arguments, resultById.get(c.id), liveById.get(c.id), { root: opts.root },
      ));
      steps.push({
        key: `turn-${turnIndex}`, turnIndex, kind: 'assistant', text: turn.content,
        ...(typeof turn.reasoning === 'string' && turn.reasoning.trim() !== '' ? { reasoning: turn.reasoning } : {}),
        ...(turn.id !== undefined ? { turnId: turn.id } : {}),
        tools, failed: turn.failed === true,
        interrupted: turn.trace?.state === 'interrupted' ||
          tools.some((t) => t.interrupted),
        steered,
      });
      return;
    }
    // Tool turn: paired results are consumed by their assistant step.
    if (turn.toolId !== undefined && callIds.has(turn.toolId)) return;
    const label = turn.toolId ?? 'unknown';
    const model = buildToolModel(
      turn.toolId ?? `orphan-${turnIndex}`, 'tool_result', '', turn, undefined,
      { root: opts.root, orphan: true },
    );
    steps.push({
      key: `turn-${turnIndex}`, turnIndex, kind: 'orphan',
      text: `Result without a matching call (${label})`,
      tools: [{ ...model, summary: `Result without a matching call (${label})` }],
      failed: turn.failed === true, interrupted: model.interrupted, steered: false,
    });
  });
  return steps;
}

/** Live calls not already represented as a committed step row. */
export function liveCallsOutsideSteps(
  steps: readonly StepModel[], live: readonly LiveToolCall[],
): LiveToolCall[] {
  const seen = new Set(steps.flatMap((s) => s.tools.map((t) => t.callId)));
  return live.filter((l) => !seen.has(l.id));
}

/** Consecutive read/list/search fold (C-06); a failure breaks the run. */
export function groupTools(tools: readonly ToolRowModel[]): ToolGroup[] {
  const groups: ToolGroup[] = [];
  let run: ToolRowModel[] = [];
  const eligible = (t: ToolRowModel): boolean =>
    t.kind === 'read' && !t.orphan &&
    t.state !== 'error' && t.state !== 'denied' && t.state !== 'interrupted';
  const flush = (): void => {
    if (run.length === 0) return;
    if (run.length >= 2) {
      groups.push({ kind: 'exploring', key: `exploring-${run[0].callId}`, tools: [...run] });
    } else {
      groups.push({ kind: 'single', key: run[0].key, tool: run[0] });
    }
    run = [];
  };
  for (const tool of tools) {
    if (eligible(tool)) run.push(tool);
    else { flush(); groups.push({ kind: 'single', key: tool.key, tool }); }
  }
  flush();
  return groups;
}

export interface HeadTailView {
  head: string[]; tail: string[]; omittedLines: number; totalLines: number;
}
/** Head+tail truncation with explicit omission count (C-05). */
export function headTailLines(
  text: string, opts: { head?: number; tail?: number } = {},
): HeadTailView {
  const headCap = opts.head ?? 20; const tailCap = opts.tail ?? 20;
  const lines = text === '' ? [] : text.split('\n');
  if (lines.length <= headCap + tailCap) {
    return { head: lines, tail: [], omittedLines: 0, totalLines: lines.length };
  }
  return {
    head: lines.slice(0, headCap),
    tail: lines.slice(lines.length - tailCap),
    omittedLines: lines.length - headCap - tailCap,
    totalLines: lines.length,
  };
}

export function omissionLine(omittedLines: number, hint?: string): string {
  const noun = omittedLines === 1 ? 'line' : 'lines';
  return hint !== undefined && hint !== ''
    ? `… +${omittedLines} ${noun} (${hint})`
    : `… +${omittedLines} ${noun}`;
}

/** Blank-line block split for tail-commit rendering (C-02). */
export function splitProseBlocks(text: string): string[] {
  if (text.trim() === '') return [];
  return text.split(/\n{2,}/).filter((b) => b.trim() !== '');
}

/** Trailing two blocks stay mutable while streaming (C-26a bound). */
export function tailCommitSplit(blocks: readonly string[]): { committed: string[]; mutable: string[] } {
  if (blocks.length <= 2) return { committed: [], mutable: [...blocks] };
  return { committed: blocks.slice(0, -2), mutable: blocks.slice(-2) };
}

/** Prompt TOC anchors (C-29): scroll-only, decoupled from revert. */
export function promptTocAnchors(
  steps: readonly StepModel[],
): { turnIndex: number; label: string; anchorId: string }[] {
  return steps.filter((s) => s.kind === 'user' && s.text.trim() !== '').map((s) => ({
    turnIndex: s.turnIndex,
    label: s.text.replace(/\s+/g, ' ').trim().slice(0, 80),
    anchorId: `cm-conv-turn-${s.turnIndex}`,
  }));
}

/** Steps before a compaction boundary keep their log position (C-46). */
export function compactionInsertIndex(steps: readonly StepModel[], through: number): number {
  let index = 0;
  for (const s of steps) if (s.turnIndex < through) index += 1;
  return Math.min(Math.max(index, 0), steps.length);
}

/** Process rows fold at turn/end unless a decision still owns the step. */
export function shouldFoldStep(input: {
  turnEnded: boolean; hasPendingDecision: boolean; hasLive: boolean;
}): boolean {
  return input.turnEnded && !input.hasPendingDecision && !input.hasLive;
}
