import { useState } from 'react';
import { TraceRow } from './TraceRowNext';
import {
  FILTERS,
  isCommandAction,
  isFailureAction,
  type TraceAction,
  type TracePaneFilter,
} from './traceActions';

export type {
  TraceAction,
  TraceActionKind,
  TraceActionOutput,
  TraceActionOutputValue,
  TraceActionStatus,
  TracePaneFilter,
} from './traceActions';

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

export interface TracePaneNextProps {
  /** Flattened tool actions derived from conversation steps (see header). */
  actions?: readonly TraceAction[];
  /** Opens the file an action acted on; omitted hides the button. */
  onOpenFile?: (path: string) => void;
  /** Initial filter; defaults to `'All tools'` and is uncontrolled after. */
  initialFilter?: TracePaneFilter;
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
