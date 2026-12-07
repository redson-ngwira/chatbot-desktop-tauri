// Agent-owned todo strip above the composer (A-06/A-18): counts
// only, read-only, NO percentage (whole-list replacement, items
// have no stable ids — hence no %, no check-off, no click-to-jump).
// Inline `{done}/{total} complete · {first active} +{extra}` with
// the parallel count in a non-truncating span; the dock header
// prints all three segments with zero omitted. Lifecycle: last
// snapshot wins; a finished list stays visible at turn end and is
// retired at the next user turn (todoModel). Without a snapshot
// this renders NOTHING — the producer is blocked on B-PLAN and is
// never faked here.

import { useState } from 'react';
import {
  dockTodoHeader, inlineTodoSummary, latestTodoSnapshot, normalizeTodoStatus,
  retireFinishedTodo, type TodoSnapshot,
} from './todoModel.ts';
import './artifacts.css';

export interface TodoStripProps {
  snapshot?: TodoSnapshot | null;
  /** Per-turn snapshots in order; last non-null wins. */
  snapshots?: readonly (TodoSnapshot | null | undefined)[];
  /** True once the next user turn has started (retires a finished list). */
  nextUserTurnStarted?: boolean;
  /** `inline` = above-composer strip; `dock` = all-segments header line. */
  variant?: 'inline' | 'dock';
  showList?: boolean;
  defaultExpanded?: boolean;
}

export function TodoStrip(props: TodoStripProps) {
  const [open, setOpen] = useState(props.defaultExpanded === true);
  const candidate = props.snapshots !== undefined
    ? latestTodoSnapshot(props.snapshots)
    : (props.snapshot ?? null);
  const snapshot = retireFinishedTodo(candidate, props.nextUserTurnStarted);
  if (snapshot === null) return null;

  const inline = inlineTodoSummary(snapshot);
  const dock = dockTodoHeader(snapshot);
  const expanded = props.showList === true || open;

  return (
    <section className="cm-art-todostrip" aria-label="Agent todo list"
      data-finished={snapshot.finished === true || undefined}>
      <div className="cm-art-todostrip-head">
        <span aria-hidden="true">☰</span>
        {props.variant === 'dock' ? (
          <span className="cm-art-todo-dock">{dock}</span>
        ) : (
          <span className="cm-art-todo-summary">
            <span aria-hidden="true">✓</span> {inline}
          </span>
        )}
        <span className="cm-art-spacer" />
        <button type="button" className="cm-art-btn" aria-expanded={expanded}
          onClick={() => setOpen((v) => !v)}>
          {expanded ? 'Hide steps' : 'Show steps'}
        </button>
      </div>
      {props.variant !== 'dock' ? (
        <p className="cm-art-note cm-art-todo-dockline">{dock}</p>
      ) : null}
      {expanded ? (
        <ul className="cm-art-todo-list">
          {snapshot.items.map((item, i) => {
            const st = normalizeTodoStatus(item.status ?? 'pending');
            return (
              <li key={i} className={`cm-art-todo-item cm-art-todo-item--${st.status}`}>
                <span aria-hidden="true">{st.glyph}</span>
                <span className="cm-art-todo-status">{st.label}</span>
                <span>{item.text}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {snapshot.finished === true ? (
        <p className="cm-art-note">Finished list — kept visible until the next user turn, then retired.</p>
      ) : null}
    </section>
  );
}
