import { useId, useState } from 'react';
import { GitPullRequest } from 'lucide-react';
import type { PullRequestContext, PullRequestSelection } from '../../bridge/types';
import type { usePullRequestNext } from './usePullRequestNext';

/**
 * Pull-request panel — fresh reimplementation of the old
 * `PullRequestPanel` (toggle button, context load, remote selection
 * form, inline publish confirmation).
 *
 * Props-driven: the integrator owns the hook and passes its whole
 * return surface as `controller` (`usePullRequestNext(accountId,
 * projectRoot)`). The panel calls `controller.load()` when first
 * expanded, and `controller.open(selection, publish)` from the form;
 * `context` / `loading` / `publishing` / `error` / `notice` drive the
 * rendered states. There are no Tauri calls here.
 *
 * Behaviour carried over from the old panel:
 * - Collapsed behind a "Pull request" toggle (`aria-expanded`); the
 *   first expansion loads the context (branch, commit, remotes).
 * - Without a remote that has a push destination, the form area shows
 *   the "Add a GitHub remote…" guidance instead. A load/open failure
 *   shows an alert plus a "Refresh details" button that reloads.
 * - The form is keyed by `context.commit`, so a new HEAD resets the
 *   selection. Defaults: head remote `origin` (else the first remote
 *   with a push repository), base remote `upstream` (else the head
 *   remote), base branch the base remote's default branch. Changing
 *   the base remote re-seeds the base branch from that remote.
 * - "Open GitHub comparison" submits without publishing. "Publish and
 *   compare" first opens an inline confirm naming the branch, the
 *   destination commit (short hash) and the head push repository;
 *   only "Publish branch" submits with `publish: true`. Editing any
 *   field dismisses the confirm. The actions are disabled when the
 *   base branch is blank, a remote cannot be resolved, or the head
 *   branch already equals the chosen base branch on the same
 *   repository.
 *
 * Class names (`cn-pr-panel__*`) are styling hooks for the shell
 * slice; this file ships no CSS.
 */
export interface PullRequestPanelNextProps {
  /** Whole return surface of `usePullRequestNext`. */
  controller: ReturnType<typeof usePullRequestNext>;
  /** The panel is inert (e.g. no project scope) — disables all controls. */
  disabled?: boolean;
}

type PullRequestController = ReturnType<typeof usePullRequestNext>;

export default function PullRequestPanelNext({
  controller,
  disabled = false,
}: PullRequestPanelNextProps) {
  const [expanded, setExpanded] = useState(false);
  const context = controller.context;

  function toggle() {
    const next = !expanded;
    setExpanded(next);
    if (next) void controller.load();
  }

  return (
    <section className="cn-pr-panel" aria-label="Pull request">
      <button
        type="button"
        className="cn-pr-panel__toggle"
        aria-expanded={expanded}
        disabled={disabled || controller.publishing}
        onClick={toggle}
      >
        <GitPullRequest size={15} aria-hidden /> Pull request
      </button>

      {expanded && (
        <div className="cn-pr-panel__body">
          {controller.loading && (
            <p className="cn-pr-panel__message cn-pr-panel__message--loading" role="status">
              Reading Git remotes…
            </p>
          )}
          {controller.error && (
            <p className="cn-pr-panel__message cn-pr-panel__message--error" role="alert">
              {controller.error}
            </p>
          )}
          {controller.notice && (
            <p className="cn-pr-panel__message cn-pr-panel__message--notice" role="status">
              {controller.notice}
            </p>
          )}

          {context &&
            (context.remotes.some((remote) => remote.pushRepository) ? (
              <PullRequestFormNext
                key={context.commit}
                context={context}
                controller={controller}
                disabled={disabled}
              />
            ) : (
              <p className="cn-pr-panel__message cn-pr-panel__message--empty" role="status">
                Add a GitHub remote with one SSH or HTTPS push destination to prepare a pull
                request.
              </p>
            ))}

          {controller.error && (
            <button
              type="button"
              className="cn-pr-panel__refresh"
              disabled={disabled || controller.loading || controller.publishing}
              onClick={() => void controller.load()}
            >
              Refresh details
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function PullRequestFormNext({
  context,
  controller,
  disabled,
}: {
  context: PullRequestContext;
  controller: PullRequestController;
  disabled: boolean;
}) {
  const headRemoteId = useId();
  const baseRemoteId = useId();
  const baseBranchId = useId();

  const headOptions = context.remotes.filter((remote) => remote.pushRepository);
  const defaultHead = headOptions.find((remote) => remote.name === 'origin') ?? headOptions[0];
  const defaultBase = context.remotes.find((remote) => remote.name === 'upstream') ?? defaultHead;
  const [selection, setSelection] = useState<PullRequestSelection>({
    headRemote: defaultHead.name,
    baseRemote: defaultBase.name,
    baseBranch: defaultBase.defaultBranch,
  });
  const [confirming, setConfirming] = useState(false);

  const head = headOptions.find((remote) => remote.name === selection.headRemote);
  const base = context.remotes.find((remote) => remote.name === selection.baseRemote);
  const ready =
    !!selection.baseBranch.trim() &&
    !!head &&
    !!base &&
    !(
      head.pushRepository?.toLowerCase() === base.repository.toLowerCase() &&
      context.branch === selection.baseBranch.trim()
    );
  const blocked = disabled || controller.publishing;

  function update(next: Partial<PullRequestSelection>) {
    setConfirming(false);
    setSelection((value) => ({ ...value, ...next }));
  }

  function publish() {
    setConfirming(false);
    void controller.open(selection, true);
  }

  return (
    <div className="cn-pr-panel__form">
      <p className="cn-pr-panel__head">
        Head <strong>{context.branch}</strong> · <code>{context.commit.slice(0, 10)}</code>
      </p>

      <div className="cn-pr-panel__field">
        <label htmlFor={headRemoteId}>Head remote</label>
        <select
          id={headRemoteId}
          className="cn-pr-panel__select"
          value={selection.headRemote}
          disabled={blocked}
          onChange={(event) => update({ headRemote: event.target.value })}
        >
          {headOptions.map((remote) => (
            <option key={remote.name} value={remote.name}>
              {remote.name} · {remote.pushRepository}
            </option>
          ))}
        </select>
      </div>

      <div className="cn-pr-panel__field">
        <label htmlFor={baseRemoteId}>Base repository</label>
        <select
          id={baseRemoteId}
          className="cn-pr-panel__select"
          value={selection.baseRemote}
          disabled={blocked}
          onChange={(event) => {
            const remote = context.remotes.find((item) => item.name === event.target.value);
            if (remote) update({ baseRemote: remote.name, baseBranch: remote.defaultBranch });
          }}
        >
          {context.remotes.map((remote) => (
            <option key={remote.name} value={remote.name}>
              {remote.name} · {remote.repository}
            </option>
          ))}
        </select>
      </div>

      <div className="cn-pr-panel__field">
        <label htmlFor={baseBranchId}>Base branch</label>
        <input
          id={baseBranchId}
          className="cn-pr-panel__input"
          value={selection.baseBranch}
          maxLength={240}
          autoComplete="off"
          disabled={blocked}
          onChange={(event) => update({ baseBranch: event.target.value })}
          placeholder="main"
        />
      </div>

      {confirming ? (
        <div className="cn-pr-panel__confirm" role="group" aria-label="Confirm branch publication">
          <p>
            Publish <strong>{context.branch}</strong> at{' '}
            <code>{context.commit.slice(0, 10)}</code> to{' '}
            <strong>{head?.pushRepository}</strong>?
          </p>
          <div className="cn-pr-panel__confirm-actions">
            <button
              type="button"
              className="cn-pr-panel__publish"
              disabled={blocked || !ready}
              onClick={publish}
            >
              Publish branch
            </button>
            <button
              type="button"
              className="cn-pr-panel__cancel"
              disabled={blocked}
              onClick={() => setConfirming(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="cn-pr-panel__actions">
          <button
            type="button"
            className="cn-pr-panel__compare"
            disabled={blocked || !ready}
            onClick={() => void controller.open(selection, false)}
          >
            Open GitHub comparison
          </button>
          <button
            type="button"
            className="cn-pr-panel__publish-entry"
            disabled={blocked || !ready}
            onClick={() => setConfirming(true)}
          >
            Publish and compare
          </button>
        </div>
      )}

      {controller.publishing && (
        <p className="cn-pr-panel__message cn-pr-panel__message--loading" role="status">
          Waiting for Git…
        </p>
      )}
    </div>
  );
}
