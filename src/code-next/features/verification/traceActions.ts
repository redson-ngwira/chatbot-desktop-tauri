import { Check, Circle, CircleAlert, History, Shield, X } from 'lucide-react';

/**
 * Trace action model and pure helpers: types, filter/status constants,
 * and the filtering/mapping helpers used by `TracePaneNext`/`TraceRow`.
 */

export type TraceActionStatus =
  | 'preparing'
  | 'approval'
  | 'running'
  | 'queued'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'interrupted'
  | 'complete'
  // Tolerate future/other step vocabularies without a type error here.
  | (string & {});

export type TraceActionKind = 'read' | 'edit' | 'command' | 'other';

export interface TraceActionOutput {
  stdout?: string;
  stderr?: string;
}

/** Output carried by an action: a plain string, or live stdout/stderr. */
export type TraceActionOutputValue = string | TraceActionOutput;

export interface TraceAction {
  /** Stable row key; falls back to `${name}-${index}` when omitted. */
  key?: string;
  /** Tool name, e.g. `read_file`, `run_project_check` (StepRow: `call.name`). */
  name: string;
  /** Human row label (StepRow: `label`); falls back to the prettified name. */
  label?: string;
  /** Tool family (StepRow: `kind`); drives the Commands filter and icon. */
  kind?: TraceActionKind | (string & {});
  /** Step status (StepRow: `status`). */
  status: TraceActionStatus;
  /** Tool duration in milliseconds (StepRow: `durationMs`). */
  durationMs?: number;
  /** Alias for `durationMs`: a number of ms or a pre-formatted string. */
  duration?: number | string;
  /**
   * Tool output (StepRow: `result.content`, or the live stdout/stderr
   * object for an in-flight call). Rendered in `<pre>` blocks.
   */
  output?: TraceActionOutputValue;
  /** Live stdout supplied instead of `output`. */
  stdout?: string;
  /** Live stderr supplied instead of `output`. */
  stderr?: string;
  /** Live output supplied instead of `output` (StepRow: `liveOutput`). */
  liveOutput?: TraceActionOutput;
  /** File path the tool acted on; enables the "Open file" button. */
  path?: string;
  /** Working directory for command tools (StepRow: `scope`). */
  scope?: string;
  /** Short trailing detail shown after the label (StepRow: `summary`). */
  summary?: string;
  /** Raw tool arguments JSON; pretty-printed in a nested collapsible. */
  arguments?: string;
}

export type TracePaneFilter = 'All tools' | 'Commands' | 'Failures';

export const FILTERS: readonly TracePaneFilter[] = ['All tools', 'Commands', 'Failures'];

export const COMMAND_TOOL_NAMES: ReadonlySet<string> = new Set([
  'run_command',
  'run_project_command',
  'run_project_check',
]);

export const STATUS_LABELS: Record<string, string> = {
  preparing: 'Preparing',
  approval: 'Approval needed',
  running: 'Running',
  queued: 'Queued',
  succeeded: 'Done',
  complete: 'Done',
  failed: 'Failed',
  skipped: 'Skipped',
  interrupted: 'Interrupted',
};

export const STATUS_ICONS: Record<string, typeof Check> = {
  preparing: History,
  approval: Shield,
  running: Circle,
  queued: Circle,
  succeeded: Check,
  complete: Check,
  failed: CircleAlert,
  skipped: X,
  interrupted: History,
};

function formatDurationMs(durationMs: number | undefined): string | undefined {
  if (durationMs === undefined || !Number.isFinite(durationMs) || durationMs < 0) {
    return undefined;
  }
  const elapsed = Math.round(durationMs);
  return elapsed < 1000 ? `${elapsed} ms` : `${(elapsed / 1000).toFixed(1)}s`;
}

export function actionDuration(action: TraceAction): string | undefined {
  const fromMs = formatDurationMs(action.durationMs);
  if (fromMs) return fromMs;
  if (typeof action.duration === 'number') return formatDurationMs(action.duration);
  return action.duration || undefined;
}

export function isCommandAction(action: TraceAction): boolean {
  return action.kind === 'command' || COMMAND_TOOL_NAMES.has(action.name);
}

export function isFailureAction(action: TraceAction): boolean {
  return action.status === 'failed' || action.status === 'interrupted';
}

export function prettyName(name: string): string {
  return name.replace(/_/g, ' ');
}

export function argumentsText(source: string): string {
  try {
    return JSON.stringify(JSON.parse(source), null, 2);
  } catch {
    return source;
  }
}
