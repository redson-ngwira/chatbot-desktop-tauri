import { useId, useState, type FormEvent } from 'react';
import { GitBranch, RefreshCw } from 'lucide-react';
import type { WorktreeAction } from '../../bridge/types';
import type { useWorktreesNext } from './useWorktreesNext';

/**
 * Git worktrees panel — fresh reimplementation of the old `WorktreePanel`.
 *
 * Props-driven: the integrator owns the hook and passes its whole return
 * surface as `worktrees` (`useWorktreesNext(accountId, projectRoot,
 * visible, onSwitched)`). Unlike the old panel there is no separate
 * `onSwitch` prop: listing and switching both live on the hook now, so
 * Open / Create call `worktrees.switchWorktree(action)`, which resolves
 * the new project root (or `null` on failure, with the message exposed
 * via `worktrees.error` after a refresh).
 *
 * Behaviour carried over from the old panel:
 * - Each worktree shows its branch (or "Detached HEAD"), whether it is
 *   the primary or a linked checkout, and its path (`title` plus a path
 *   line). The active worktree is marked "Current" (`aria-current`);
 *   every other row gets an Open (switch) button.
 * - "New worktree" reveals a branch-name form (trimmed, required,
 *   maxLength 48) that creates from `{ type: 'create', name }`; on
 *   success the form closes and clears, on failure it stays open with
 *   the typed name so the user can retry or cancel. The create
 *   affordance only appears once the list is non-empty, as before.
 * - Refresh re-lists; loading/error lines render above the list.
 *
 * Busy handling: `disabled` (pane inert) or the hook's `switching`
 * flag disables every control; `loading` additionally disables Refresh
 * and shows the reading/switching status lines. An empty (but loaded,
 * error-free) list shows an explicit empty state instead of just a
 * header, as the old panel did.
 *
 * Class names (`cn-worktrees__*`) are styling hooks for the shell
 * slice; this file ships no CSS.
 */
export interface WorktreePanelNextProps {
  /** Whole return surface of `useWorktreesNext`. */
  worktrees: ReturnType<typeof useWorktreesNext>;
  /** The pane is inert (e.g. no project scope) — disables all controls. */
  disabled?: boolean;
}

export default function WorktreePanelNext({
  worktrees,
  disabled = false,
}: WorktreePanelNextProps) {
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const nameId = useId();

  const busy = disabled || worktrees.switching;
  const refreshDisabled = busy || worktrees.loading;

  async function runSwitch(action: WorktreeAction) {
    if (busy) return;
    await worktrees.switchWorktree(action);
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    const branch = name.trim();
    if (!branch || busy) return;
    const root = await worktrees.switchWorktree({ type: 'create', name: branch });
    if (root !== null) {
      setName('');
      setCreating(false);
    }
    // On failure the hook has already refreshed the list and set
    // `error`; keep the form (and the typed name) open for a retry.
  }

  return (
    <section
      className="cn-worktrees"
      aria-label="Git worktrees"
      aria-busy={worktrees.loading || worktrees.switching || undefined}
    >
      <header className="cn-worktrees__head">
        <strong className="cn-worktrees__title">
          <GitBranch size={15} aria-hidden /> Worktrees
        </strong>
        <button
          type="button"
          className="cn-worktrees__icon-button"
          onClick={worktrees.refresh}
          disabled={refreshDisabled}
          aria-label="Refresh worktrees"
        >
          <RefreshCw size={14} aria-hidden />
        </button>
      </header>

      {worktrees.loading && (
        <p className="cn-worktrees__message cn-worktrees__message--loading" role="status">
          Reading worktrees…
        </p>
      )}
      {worktrees.switching && (
        <p className="cn-worktrees__message cn-worktrees__message--loading" role="status">
          Switching worktree…
        </p>
      )}
      {worktrees.error && (
        <p className="cn-worktrees__message cn-worktrees__message--error" role="alert">
          {worktrees.error}
        </p>
      )}
      {!worktrees.loading && !worktrees.error && worktrees.items.length === 0 && (
        <p className="cn-worktrees__message cn-worktrees__message--empty" role="status">
          No worktrees found.
        </p>
      )}

      {worktrees.items.length > 0 && (
        <>
          <ul className="cn-worktrees__list">
            {worktrees.items.map((item) => (
              <li
                key={item.path}
                className={
                  item.active ? 'cn-worktrees__item cn-worktrees__item--current' : 'cn-worktrees__item'
                }
              >
                <div className="cn-worktrees__item-main" title={item.path}>
                  <strong className="cn-worktrees__branch">
                    {item.branch || 'Detached HEAD'}
                  </strong>
                  <small className="cn-worktrees__kind">
                    {item.primary ? 'Primary checkout' : 'Linked checkout'}
                  </small>
                  <small className="cn-worktrees__path">{item.path}</small>
                </div>
                {item.active ? (
                  <span className="cn-worktrees__current" aria-current="true">
                    Current
                  </span>
                ) : (
                  <button
                    type="button"
                    className="cn-worktrees__open"
                    disabled={busy}
                    aria-label={`Switch to ${item.branch || item.path}`}
                    onClick={() => void runSwitch({ type: 'open', path: item.path })}
                  >
                    Open
                  </button>
                )}
              </li>
            ))}
          </ul>

          {creating ? (
            <form className="cn-worktrees__create" onSubmit={create}>
              <label htmlFor={nameId}>Branch name</label>
              <div className="cn-worktrees__create-row">
                <input
                  id={nameId}
                  className="cn-worktrees__create-input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="fix-rendering"
                  autoComplete="off"
                  maxLength={48}
                  required
                  disabled={busy}
                />
                <button
                  type="submit"
                  className="cn-worktrees__create-submit"
                  disabled={busy || !name.trim()}
                >
                  Create
                </button>
                <button
                  type="button"
                  className="cn-worktrees__create-cancel"
                  disabled={busy}
                  onClick={() => setCreating(false)}
                >
                  Cancel
                </button>
              </div>
              <p className="cn-worktrees__create-hint">
                Starts from the current commit. Uncommitted changes stay in their checkout.
              </p>
            </form>
          ) : (
            <button
              type="button"
              className="cn-worktrees__new"
              disabled={busy}
              onClick={() => setCreating(true)}
            >
              New worktree
            </button>
          )}
        </>
      )}
    </section>
  );
}
