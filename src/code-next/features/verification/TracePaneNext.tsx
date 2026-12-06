import { useState, type ReactNode } from 'react';
import {
  Check,
  ChevronRight,
  Circle,
  CircleAlert,
  FileCode2,
  FileSearch,
  Folder,
  History,
  PencilLine,
  Shield,
  SquareTerminal,
  X,
} from 'lucide-react';

/**
 * Tool trace pane (rewrite slice: verification).
 *
 * Fresh reimplementation of the old `TracePane` + `ToolActivity` pair,
 * driven by a flattened action list instead of the old `TaskAction`
 * derivation. The integrator maps conversation steps (the code-next
 * `ToolStep` shape rendered by `StepRow`) onto {@link TraceAction} —
 * the mapping is mechanical:
 *
 * ```ts
 * const actions: TraceAction[] = tools.map((tool) => ({
 *   key: tool.key,
 *   name: tool.call.name,
 *   label: tool.label,
 *   kind: tool.kind,
 *   status: tool.status,
 *   durationMs: tool.durationMs,
 *   output: tool.result?.content ?? tool.liveOutput,
 *   path: tool.path,
 *   scope: tool.scope,
 *   summary: tool.summary,
 *   arguments: tool.call.arguments,
 * }));
 * ```
 *
 * (`tool-group` result steps map the same way with
 * `name: tool.toolId ?? 'tool'`, `status: succeeded|failed|…` from the
 * result status, `output: result.content`.)
 *
 * Filters mirror the old pane: "All tools", "Commands" (kind `command`,
 * or the known command/check tool names when no kind is supplied), and
 * "Failures" (status `failed` or `interrupted`). Rows are collapsible
 * `<details>` (failed/interrupted start open), show the formatted
 * duration in place of "Done" for succeeded actions, render output
 * (string, or stdout/stderr blocks), and offer "Open file" via
 * `onOpenFile` when the action carries a `path` — except `list_files`,
 * whose path is a directory listing target, as in the old pane.
 *
 * Styling: `cn-trace*` class hooks only (plus `cn-btn` bases); no CSS
 * ships here. Status also carries `data-state` and an `is-<status>`
 * class for the styles slice.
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

export interface TracePaneNextProps {
  /** Flattened tool actions derived from conversation steps (see header). */
  actions?: readonly TraceAction[];
  /** Opens the file an action acted on; omitted hides the button. */
  onOpenFile?: (path: string) => void;
  /** Initial filter; defaults to `'All tools'` and is uncontrolled after. */
  initialFilter?: TracePaneFilter;
}

const FILTERS: readonly TracePaneFilter[] = ['All tools', 'Commands', 'Failures'];

const COMMAND_TOOL_NAMES: ReadonlySet<string> = new Set([
  'run_command',
  'run_project_command',
  'run_project_check',
]);

const STATUS_LABELS: Record<string, string> = {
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

const STATUS_ICONS: Record<string, typeof Check> = {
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

function actionDuration(action: TraceAction): string | undefined {
  const fromMs = formatDurationMs(action.durationMs);
  if (fromMs) return fromMs;
  if (typeof action.duration === 'number') return formatDurationMs(action.duration);
  return action.duration || undefined;
}

function isCommandAction(action: TraceAction): boolean {
  return action.kind === 'command' || COMMAND_TOOL_NAMES.has(action.name);
}

function isFailureAction(action: TraceAction): boolean {
  return action.status === 'failed' || action.status === 'interrupted';
}

function prettyName(name: string): string {
  return name.replace(/_/g, ' ');
}

function argumentsText(source: string): string {
  try {
    return JSON.stringify(JSON.parse(source), null, 2);
  } catch {
    return source;
  }
}

function outputBlocks(action: TraceAction): ReactNode {
  const blocks: ReactNode[] = [];

  if (typeof action.output === 'string') {
    blocks.push(
      <pre key="output" aria-label="Tool output">
        {action.output || 'No output.'}
      </pre>,
    );
    return blocks;
  }

  const structured: TraceActionOutput = {
    stdout: action.output?.stdout ?? action.stdout ?? action.liveOutput?.stdout,
    stderr: action.output?.stderr ?? action.stderr ?? action.liveOutput?.stderr,
  };
  if (structured.stdout) {
    blocks.push(
      <pre key="stdout" aria-label="Live standard output">
        {structured.stdout}
      </pre>,
    );
  }
  if (structured.stderr) {
    blocks.push(
      <pre key="stderr" aria-label="Live standard error">
        {structured.stderr}
      </pre>,
    );
  }
  return blocks;
}

function TraceRow({
  action,
  onOpenFile,
}: {
  action: TraceAction;
  onOpenFile?: (path: string) => void;
}) {
  const status = action.status;
  const statusLabel = STATUS_LABELS[status] ?? status;
  const StatusIcon = STATUS_ICONS[status] ?? Circle;
  const KindIcon =
    action.kind === 'command' || COMMAND_TOOL_NAMES.has(action.name)
      ? SquareTerminal
      : action.kind === 'edit'
        ? PencilLine
        : action.name === 'list_files'
          ? Folder
          : action.kind === 'read'
            ? FileSearch
            : Circle;

  const timing = actionDuration(action);
  const statusText =
    (status === 'succeeded' || status === 'complete') && timing ? timing : statusLabel;
  const label = action.label ?? prettyName(action.name);
  const canOpen = Boolean(action.path && onOpenFile && action.name !== 'list_files');
  const openByDefault = status === 'failed' || status === 'interrupted';

  return (
    <li className={`cn-trace__row is-${status}`} data-state={status}>
      <details open={openByDefault ? true : undefined}>
        <summary>
          <span className="cn-trace__kind">
            <KindIcon size={14} aria-hidden />
            <ChevronRight size={14} aria-hidden />
          </span>
          <span
            className="cn-trace__label"
            title={[label, action.summary].filter(Boolean).join(' ')}
          >
            {label}
            {action.summary && <code>{action.summary}</code>}
          </span>
          <span className="cn-trace__status" aria-label={statusLabel}>
            <StatusIcon size={13} aria-hidden />
            <span>{statusText}</span>
          </span>
        </summary>
        <div className="cn-trace__detail">
          {(action.scope || canOpen) && (
            <div className="cn-trace__meta">
              {action.scope && (
                <span>
                  Working directory <code>{action.scope}</code>
                </span>
              )}
              {canOpen && action.path && onOpenFile && (
                <button
                  type="button"
                  className="cn-btn cn-btn--sm"
                  onClick={() => onOpenFile(action.path as string)}
                >
                  <FileCode2 size={13} aria-hidden /> Open file
                </button>
              )}
            </div>
          )}
          {outputBlocks(action)}
          {action.arguments && (
            <details className="cn-trace__arguments">
              <summary>Tool arguments · {action.name}</summary>
              <pre>{argumentsText(action.arguments)}</pre>
            </details>
          )}
        </div>
      </details>
    </li>
  );
}

export function TracePaneNext({
  actions = [],
  onOpenFile,
  initialFilter = 'All tools',
}: TracePaneNextProps) {
  const [filter, setFilter] = useState<TracePaneFilter>(initialFilter);

  const selected = actions.filter((action) => {
    if (filter === 'Commands') return isCommandAction(action);
    if (filter === 'Failures') return isFailureAction(action);
    return true;
  });

  return (
    <section className="cn-trace" aria-label="Tool trace">
      <h2 className="cn-pane-title">Tool trace</h2>
      <div className="cn-trace__filters" role="group" aria-label="Filter tool activity">
        {FILTERS.map((item) => (
          <button
            key={item}
            type="button"
            className="cn-btn cn-btn--sm cn-trace__filter"
            aria-pressed={filter === item}
            onClick={() => setFilter(item)}
          >
            {item}
          </button>
        ))}
      </div>
      {selected.length ? (
        <ul className="cn-trace__list" aria-label="Tool calls">
          {selected.map((action, index) => (
            <TraceRow
              key={action.key ?? `${action.name}-${index}`}
              action={action}
              onOpenFile={onOpenFile}
            />
          ))}
        </ul>
      ) : (
        <p className="cn-trace__empty" role="status">
          {actions.length ? 'No matching calls.' : 'Tool calls for this task will appear here.'}
        </p>
      )}
    </section>
  );
}

export default TracePaneNext;
