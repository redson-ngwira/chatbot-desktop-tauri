// Pure todo-snapshot model (A-06/A-18, owned by artifacts): the
// agent-owned snapshot the TodoStrip renders. Producer half is
// blocked on B-PLAN (backend `todo_write` tool) — until a snapshot
// exists this module renders nothing and nothing is faked.
//
// Lifecycle (stated in code, A-06): the LAST snapshot walking turns
// wins (whole-list replacement, no stable item ids — hence no %,
// no check-off, no click-to-jump). A finished list stays visible at
// turn end and is retired at the next user turn.

export type TodoItemStatus = 'pending' | 'active' | 'done';

/** One agent-owned todo item. `status` keeps its raw spelling; known values are pending/active/done. */
export interface TodoItem {
  text: string;
  status: string;
}

export interface TodoSnapshot {
  items: readonly TodoItem[];
  /** Producer marked the whole list finished (end of turn). */
  finished?: boolean;
}

export interface TodoCounts {
  done: number;
  total: number;
  active: number;
  pending: number;
  firstActiveText: string | null;
  firstActiveIndex: number;
  /** Parallel actives besides the first (the `+{extra}` count). */
  extraActive: number;
}

export function normalizeTodoStatus(raw: string): { status: TodoItemStatus; label: string; glyph: string } {
  const key = raw.trim().toLowerCase();
  if (key === 'done' || key === 'completed' || key === 'complete') return { status: 'done', label: 'done', glyph: '✓' };
  if (key === 'active' || key === 'in_progress' || key === 'in-progress' || key === 'running') {
    return { status: 'active', label: 'active', glyph: '▸' };
  }
  if (key === 'pending' || key === 'todo') return { status: 'pending', label: 'pending', glyph: '○' };
  // Unknown status words are preserved verbatim as the label and
  // counted with the not-done remainder — never silently relabelled
  // done/active.
  return { status: 'pending', label: raw !== '' ? raw : 'pending', glyph: '○' };
}

/** Glyph AND text status (never colour-only, A-18). */
export function todoStatusGlyph(status: string): string {
  return normalizeTodoStatus(status).glyph;
}

export function todoStatusLabel(status: string): string {
  return normalizeTodoStatus(status).label;
}

export function todoCounts(snapshot: TodoSnapshot | null | undefined): TodoCounts {
  const items = snapshot?.items ?? [];
  let done = 0;
  let active = 0;
  let pending = 0;
  let firstActiveText: string | null = null;
  let firstActiveIndex = -1;
  items.forEach((item, index) => {
    const { status } = normalizeTodoStatus(item.status ?? 'pending');
    if (status === 'done') done += 1;
    else if (status === 'active') {
      active += 1;
      if (firstActiveText === null) { firstActiveText = item.text; firstActiveIndex = index; }
    } else pending += 1;
  });
  return {
    done, total: items.length, active, pending,
    firstActiveText, firstActiveIndex,
    extraActive: Math.max(0, active - 1),
  };
}

/**
 * Inline strip format (A-06/A-18): `{done}/{total} complete · {first active} +{extra}`.
 * The `+{extra}` parallel count appears only when a parallel active
 * exists. Null when there is no snapshot (renders nothing).
 */
export function inlineTodoSummary(snapshot: TodoSnapshot | null | undefined): string | null {
  if (snapshot === null || snapshot === undefined || snapshot.items.length === 0) return null;
  const c = todoCounts(snapshot);
  let out = `${c.done}/${c.total} complete`;
  if (c.firstActiveText !== null) {
    out += ` · ${c.firstActiveText}`;
    if (c.extraActive > 0) out += ` +${c.extraActive}`;
  }
  return out;
}

/**
 * Dock header (A-06): `{done} completed · {active} in progress · {pending} pending`
 * with ZERO segments omitted — every segment prints even at zero.
 */
export function dockTodoHeader(snapshot: TodoSnapshot | null | undefined): string | null {
  if (snapshot === null || snapshot === undefined || snapshot.items.length === 0) return null;
  const c = todoCounts(snapshot);
  return `${c.done} completed · ${c.active} in progress · ${c.pending} pending`;
}

/** Last-snapshot-wins walking turns (A-06): the final non-null entry is the snapshot. */
export function latestTodoSnapshot(
  snapshots: readonly (TodoSnapshot | null | undefined)[],
): TodoSnapshot | null {
  let latest: TodoSnapshot | null = null;
  for (const snap of snapshots) if (snap !== null && snap !== undefined) latest = snap;
  return latest;
}

/**
 * Lifecycle gate (A-06): empty renders nothing; a finished list is
 * KEPT visible at turn end and RETIRED once the next user turn has
 * started (`nextUserTurnStarted`).
 */
export function retireFinishedTodo(
  snapshot: TodoSnapshot | null | undefined,
  nextUserTurnStarted: boolean | undefined,
): TodoSnapshot | null {
  if (snapshot === null || snapshot === undefined || snapshot.items.length === 0) return null;
  if (snapshot.finished === true && nextUserTurnStarted === true) return null;
  return snapshot;
}

/** Resolve the strip snapshot: last-wins over turn snapshots, then the lifecycle gate. */
export function resolveVisibleTodo(
  snapshots: readonly (TodoSnapshot | null | undefined)[],
  opts: { nextUserTurnStarted?: boolean } = {},
): TodoSnapshot | null {
  return retireFinishedTodo(latestTodoSnapshot(snapshots), opts.nextUserTurnStarted);
}
