// One task row (T-03/T-13): status text + dot (never colour-only),
// elapsed only when supplied, pending count, click opens the task
// (parent clears done-unseen), inline rename, archive/restore,
// favorite, and delete only when a deletion seam is injected —
// archive is reversible and never labelled as delete. Lifecycle
// refusals are spoken inline via the pure guards in railModel.ts.

import { useState } from 'react';
import { Archive, ArchiveRestore, Pencil, Star, Trash2 } from 'lucide-react';
import { formatElapsedMs, type TaskStatusView } from './taskStatus.ts';
import {
  deleteConfirmationText, normalizeRename, taskLifecycleGuard,
  type TaskContentMatch, type TaskRailEntry,
} from './railModel.ts';

export type TaskLifecycleResult = boolean | void;

export interface TaskRowProps {
  entry: TaskRailEntry;
  status: TaskStatusView;
  active?: boolean;
  snippets?: readonly TaskContentMatch[];
  onOpen?(taskId: string): void;
  /** Persisted rename seam (session S2-20); null clears to derived title. */
  onRename?(taskId: string, title: string | null): TaskLifecycleResult | Promise<TaskLifecycleResult>;
  onSetArchived?(taskId: string, archived: boolean): TaskLifecycleResult | Promise<TaskLifecycleResult>;
  onSetFavorite?(taskId: string, favorite: boolean): TaskLifecycleResult | Promise<TaskLifecycleResult>;
  /** Optional permanent-delete seam; absent = no delete affordance. */
  onDeleteTask?(taskId: string): TaskLifecycleResult | Promise<TaskLifecycleResult>;
}

const SAVE_FAILED = 'That change was not saved — try again.';

export function TaskRow(props: TaskRowProps) {
  const { entry, status } = props;
  const taskId = entry.summary.id;
  const title = entry.summary.title;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const elapsed = formatElapsedMs(status.elapsedMs);

  const run = async (
    action: (() => TaskLifecycleResult | Promise<TaskLifecycleResult>) | undefined,
    done?: () => void,
  ): Promise<void> => {
    if (action === undefined || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await action();
      if (result === false) {
        setMessage(SAVE_FAILED);
      } else {
        done?.();
      }
    } catch {
      setMessage(SAVE_FAILED);
    } finally {
      setBusy(false);
    }
  };

  const guardMessage = (verb: 'archive' | 'delete'): boolean => {
    const guard = taskLifecycleGuard(entry, status, verb);
    if (!guard.allowed) {
      setMessage(guard.reason);
      return false;
    }
    return true;
  };

  const saveRename = (): void => {
    void run(() => props.onRename?.(taskId, normalizeRename(draft)), () => setEditing(false));
  };

  return (
    <div className={`cm-tasks-row${props.active ? ' cm-tasks-row--active' : ''}`}
      data-status-kind={status.kind}>
      <span className="cm-tasks-dot" data-dot={status.dot} aria-hidden="true" />
      <div className="cm-tasks-main">
        {editing ? (
          <form className="cm-tasks-rename" onSubmit={(e) => { e.preventDefault(); saveRename(); }}>
            <label className="cm-tasks-sr" htmlFor={`cm-task-rename-${taskId}`}>Rename task</label>
            <input id={`cm-task-rename-${taskId}`} className="cm-tasks-rename-input"
              value={draft} disabled={busy || props.onRename === undefined} autoFocus
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') { setEditing(false); setDraft(title); } }} />
            <button type="submit" className="cm-tasks-mini" disabled={busy || props.onRename === undefined}>Save</button>
            <button type="button" className="cm-tasks-mini" disabled={busy}
              onClick={() => { setEditing(false); setDraft(title); }}>Cancel</button>
            <span className="cm-tasks-hint">Blank clears back to the derived title.</span>
          </form>
        ) : (
          <button type="button" className="cm-tasks-open"
            aria-current={props.active ? 'true' : undefined}
            aria-label={`${title}, ${status.label}`}
            disabled={props.onOpen === undefined}
            title={props.onOpen === undefined ? 'Opening is wired by the workspace host.' : title}
            onClick={() => props.onOpen?.(taskId)}>
            <span className="cm-tasks-name">{title}</span>
            <span className="cm-tasks-status">{status.label}</span>
            {elapsed !== undefined ? <span className="cm-tasks-elapsed">· {elapsed}</span> : null}
            {status.pendingCount > 0 ? (
              <span className="cm-tasks-pending">{status.pendingCount} pending</span>
            ) : null}
            {entry.archived ? <span className="cm-tasks-tag">Archived</span> : null}
          </button>
        )}
        {props.snippets !== undefined && props.snippets.length > 0 ? (
          <p className="cm-tasks-snippet" title={props.snippets[0].excerpt}>
            <span>Turn {props.snippets[0].turnIndex + 1} · {props.snippets[0].role}: </span>
            {props.snippets[0].excerpt}
          </p>
        ) : null}
        {message !== null ? (
          <p className="cm-tasks-msg" role="alert">{message}</p>
        ) : null}
        {confirmingDelete ? (
          <div className="cm-tasks-confirm">
            <p>{deleteConfirmationText(entry)}</p>
            <button type="button" className="cm-tasks-mini cm-tasks-mini--danger" disabled={busy}
              onClick={() => { setConfirmingDelete(false); void run(() => props.onDeleteTask?.(taskId)); }}>
              Delete permanently
            </button>
            <button type="button" className="cm-tasks-mini" disabled={busy}
              onClick={() => setConfirmingDelete(false)}>Keep task</button>
          </div>
        ) : null}
      </div>
      <div className="cm-tasks-actions">
        <button type="button" className="cm-tasks-icon"
          aria-pressed={entry.favorite}
          aria-label={entry.favorite ? `Unstar ${title}` : `Star ${title}`}
          disabled={busy || props.onSetFavorite === undefined}
          title={props.onSetFavorite === undefined
            ? 'Favorites are wired by the session host.'
            : entry.favorite ? 'Favorited — protected from deletion' : 'Favorite this task'}
          onClick={() => void run(() => props.onSetFavorite?.(taskId, !entry.favorite))}>
          <Star size={13} fill={entry.favorite ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
        {!editing ? (
          <button type="button" className="cm-tasks-icon" aria-label={`Rename ${title}`}
            disabled={busy || props.onRename === undefined}
            title={props.onRename === undefined ? 'Rename is wired by the session host.' : 'Rename'}
            onClick={() => { setDraft(title); setMessage(null); setEditing(true); }}>
            <Pencil size={13} aria-hidden="true" />
          </button>
        ) : null}
        {entry.archived ? (
          <button type="button" className="cm-tasks-icon" aria-label={`Restore ${title}`}
            disabled={busy || props.onSetArchived === undefined}
            title={props.onSetArchived === undefined ? 'Restore is wired by the session host.' : 'Restore from archive'}
            onClick={() => void run(() => props.onSetArchived?.(taskId, false))}>
            <ArchiveRestore size={13} aria-hidden="true" />
          </button>
        ) : (
          <button type="button" className="cm-tasks-icon" aria-label={`Archive ${title}`}
            disabled={busy || props.onSetArchived === undefined}
            title={props.onSetArchived === undefined ? 'Archive is wired by the session host.' : 'Archive (reversible)'}
            onClick={() => { if (guardMessage('archive')) void run(() => props.onSetArchived?.(taskId, true)); }}>
            <Archive size={13} aria-hidden="true" />
          </button>
        )}
        {props.onDeleteTask !== undefined ? (
          <button type="button" className="cm-tasks-icon cm-tasks-icon--danger"
            aria-label={`Delete ${title}`} disabled={busy}
            title="Delete permanently (separate from archive)"
            onClick={() => { setMessage(null); if (guardMessage('delete')) setConfirmingDelete(true); }}>
            <Trash2 size={13} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
