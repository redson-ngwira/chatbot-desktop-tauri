/**
 * Shared types for conversation steps (code-next, conversation slice).
 *
 * Split from `steps.ts`: these are the frozen transcript shapes and the
 * renderable step shapes that `groupTurns` produces. No runtime code here.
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
