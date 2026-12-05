import { useId, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  Minus,
  Plus,
  RefreshCw,
} from 'lucide-react';
import DiffView, { PatchView } from './DiffView';
import type {
  ChangeView,
  GitAction,
  GitFile,
  GitSummary,
} from '../../bridge/types';

/**
 * Review pane: proposed file edits awaiting a decision, plus the working
 * tree and the Git index (staged files) with stage/unstage and commit.
 *
 * Fully props-driven — no fetching and no Tauri calls here. The integrator
 * owns data and commands (bridge `reviewChange` / `undoChange` /
 * `forgetEdit` / `gitAction` / `gitStatus`):
 * - `workingTree` is the `gitStatus(false)` summary and `staged` the
 *   `gitStatus(true)` summary. Both are required (nullable) because the
 *   old one-view-at-a-time hook cannot populate both lists: fetch both.
 *   `null` means "not loaded yet" and renders a reading state.
 * - `busy` = a mutation is in flight: it disables every mutating control
 *   (Apply/Discard/Undo/Forget/Stage/Unstage/Commit) and Refresh, but
 *   leaves read-only navigation (open file, expanders, filter) usable.
 * - `disabled` = the pane is inert (e.g. no project scope): it disables
 *   mutating controls *and* navigation.
 *
 * Proposed-change states mirror the old `Changes.tsx`:
 * - pending (`!applied && !conflict`): Apply (`onReview(id, revision, true)`)
 *   and Discard (`onReview(id, revision, false)`).
 * - applied and/or conflict: Undo (applied only) and Forget, behind an
 *   inline confirm. Conflicts additionally show the "no longer matches
 *   either saved version" notice and get no Apply/Discard. A pending
 *   `created` file's Open button is hidden (it does not exist on disk
 *   yet); it appears once applied or conflicted. An applied-and-conflicted
 *   record is listed only under conflicts (the old pane listed it twice).
 *
 * Git file rows mirror the old `DiffFile.tsx`: expandable verbatim patch,
 * Stage/Unstage button, and no Open button for deleted files (patch
 * contains `+++ /dev/null`). The commit block mirrors the old
 * `GitCommit.tsx`, including the hidden-staged-files and
 * missing-snapshot notices; the message is cleared only when
 * `onGitAction` resolves to something other than `false`.
 *
 * Class names (`cn-review__*`) are styling hooks for the shell slice;
 * this file ships no CSS.
 */

export interface ReviewNotice {
  error?: string;
  status?: string;
}

export interface ReviewPaneNextProps {
  /** All staged-for-review edits (pending, applied and conflicted). */
  changes: ChangeView[];
  /** `gitStatus(false)` summary, or `null` while loading. */
  workingTree: GitSummary | null;
  /** `gitStatus(true)` summary, or `null` while loading. */
  staged: GitSummary | null;
  /** Git load failure, shown once above both git lists. */
  gitError?: string | null;
  /** Post-action feedback from the git hook (commit created, failures). */
  notice?: ReviewNotice | null;
  onReview: (id: string, revision: number, approve: boolean) => void;
  onUndo: (id: string) => void;
  onForget: (id: string) => void;
  onOpenFile: (path: string) => void;
  onGitAction: (action: GitAction) => Promise<boolean> | boolean;
  onRefresh: () => void;
  /** A mutation is in flight — disables mutating controls only. */
  busy?: boolean;
  /** The pane is inert — disables mutating controls and navigation. */
  disabled?: boolean;
}

function ChangeRow({
  change,
  mutatingDisabled,
  navDisabled,
  confirmingForget,
  onReview,
  onUndo,
  onAskForget,
  onKeepForget,
  onForget,
  onOpenFile,
}: {
  change: ChangeView;
  mutatingDisabled: boolean;
  navDisabled: boolean;
  confirmingForget: boolean;
  onReview: (id: string, revision: number, approve: boolean) => void;
  onUndo: (id: string) => void;
  onAskForget: (id: string) => void;
  onKeepForget: () => void;
  onForget: (id: string) => void;
  onOpenFile: (path: string) => void;
}) {
  const showOpen = !change.created || change.applied || change.conflict;
  return (
    <article className="cn-review__change">
      <header className="cn-review__change-head">
        <span className="cn-review__change-path">{change.path}</span>
        {change.created && <small className="cn-review__badge">New file</small>}
        {change.conflict && (
          <small className="cn-review__badge cn-review__badge--conflict">
            Needs inspection
          </small>
        )}
        {change.revision > 0 && !change.applied && (
          <small className="cn-review__badge">Revision {change.revision + 1}</small>
        )}
        {showOpen && (
          <button
            type="button"
            className="cn-review__icon-button"
            disabled={navDisabled}
            onClick={() => onOpenFile(change.path)}
            aria-label={`Open ${change.path}`}
          >
            <FileCode2 size={15} aria-hidden />
          </button>
        )}
      </header>

      <details className="cn-review__change-diff">
        <summary>View change</summary>
        <DiffView
          before={change.before}
          after={change.after}
          created={change.created}
          ariaLabel={`Diff for ${change.path}`}
        />
      </details>

      {change.applied || change.conflict ? (
        <>
          {change.conflict && (
            <p className="cn-review__conflict" role="alert">
              The file no longer matches either saved version. Inspect it before
              making another edit.
            </p>
          )}
          {confirmingForget ? (
            <div
              className="cn-review__confirm"
              role="group"
              aria-label="Retire review record"
            >
              <p>Remove this record from review history? Project files stay as they are.</p>
              <button type="button" disabled={navDisabled} onClick={onKeepForget}>
                Keep record
              </button>
              <button
                type="button"
                disabled={mutatingDisabled}
                onClick={() => onForget(change.id)}
              >
                Remove record
              </button>
            </div>
          ) : (
            <div className="cn-review__actions">
              {change.applied && (
                <button
                  type="button"
                  disabled={mutatingDisabled}
                  onClick={() => onUndo(change.id)}
                >
                  Undo
                </button>
              )}
              <button
                type="button"
                disabled={mutatingDisabled}
                onClick={() => onAskForget(change.id)}
              >
                {change.applied ? 'Forget undo record' : 'Remove review record'}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="cn-review__actions">
          <button
            type="button"
            disabled={mutatingDisabled}
            onClick={() => onReview(change.id, change.revision, true)}
          >
            Apply
          </button>
          <button
            type="button"
            disabled={mutatingDisabled}
            onClick={() => onReview(change.id, change.revision, false)}
          >
            Discard
          </button>
        </div>
      )}
    </article>
  );
}

function GitFileRow({
  file,
  stagedList,
  mutatingDisabled,
  navDisabled,
  open,
  onToggleOpen,
  onOpenFile,
  onGitAction,
}: {
  file: GitFile;
  stagedList: boolean;
  mutatingDisabled: boolean;
  navDisabled: boolean;
  open: boolean;
  onToggleOpen: (key: string) => void;
  onOpenFile: (path: string) => void;
  onGitAction: (action: GitAction) => Promise<boolean> | boolean;
}) {
  const key = `${stagedList ? 'staged' : 'working'}:${file.path}`;
  const deleted = file.patch.includes('+++ /dev/null');
  const status = file.status.trim();
  return (
    <article className="cn-review__git-file">
      <header className="cn-review__git-file-head">
        <button
          type="button"
          className="cn-review__icon-button"
          aria-expanded={open}
          onClick={() => onToggleOpen(key)}
          aria-label={`Toggle diff for ${file.path}`}
        >
          {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
        </button>
        <span className="cn-review__git-path">{file.path}</span>
        {file.status === '??' ? (
          <i className="cn-review__git-dot" title="Untracked" aria-label="Untracked" />
        ) : (
          status && (
            <span className="cn-review__git-status" title={`Git status ${file.status}`}>
              {status}
            </span>
          )
        )}
        {!deleted && (
          <button
            type="button"
            className="cn-review__icon-button"
            disabled={navDisabled}
            onClick={() => onOpenFile(file.path)}
            aria-label={`Open ${file.path}`}
          >
            <FileCode2 size={15} aria-hidden />
          </button>
        )}
        <button
          type="button"
          className="cn-review__icon-button"
          disabled={mutatingDisabled}
          aria-label={`${stagedList ? 'Unstage' : 'Stage'} ${file.path}`}
          title={stagedList ? 'Unstage file' : 'Stage file'}
          onClick={() =>
            onGitAction({ type: stagedList ? 'unstage' : 'stage', path: file.path })
          }
        >
          {stagedList ? <Minus size={15} aria-hidden /> : <Plus size={15} aria-hidden />}
        </button>
        <span
          className="cn-review__git-stats"
          aria-label={`${file.additions} added, ${file.deletions} removed`}
        >
          <b>+{file.additions}</b> <em>-{file.deletions}</em>
        </span>
      </header>
      {open && !file.patch && (
        <p className="cn-review__empty" role="status">
          A text diff is unavailable for this file.
        </p>
      )}
      {open && file.patch && <PatchView patch={file.patch} />}
    </article>
  );
}

function CommitForm({
  summary,
  mutatingDisabled,
  onGitAction,
}: {
  summary: GitSummary;
  mutatingDisabled: boolean;
  onGitAction: (action: GitAction) => Promise<boolean> | boolean;
}) {
  const [message, setMessage] = useState('');
  const messageId = useId();
  const snapshot = summary.commitSnapshot;

  if (summary.hiddenStagedFiles > 0) {
    return (
      <p className="cn-review__git-error" role="status">
        Review can display only part of the Git index. Use Terminal to review and
        commit all staged files.
      </p>
    );
  }
  if (!snapshot) {
    return summary.files.length > 0 ? (
      <p className="cn-review__git-error" role="status">
        A commit requires a branch and a current, conflict-free Git index.
      </p>
    ) : null;
  }

  const commitSnapshot = snapshot;
  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (mutatingDisabled || !message.trim()) return;
    const ok = await onGitAction({ type: 'commit', snapshot: commitSnapshot, message });
    if (ok !== false) setMessage('');
  }

  return (
    <form className="cn-review__commit" onSubmit={onSubmit}>
      <label htmlFor={messageId}>Commit message</label>
      <textarea
        id={messageId}
        value={message}
        maxLength={4096}
        rows={2}
        disabled={mutatingDisabled}
        onChange={(event) => setMessage(event.target.value)}
        placeholder="Describe the staged changes"
      />
      <button
        type="submit"
        className="cn-review__commit-button"
        disabled={mutatingDisabled || !message.trim()}
      >
        <GitCommitHorizontal size={15} aria-hidden /> Commit staged changes
      </button>
    </form>
  );
}

export default function ReviewPaneNext({
  changes,
  workingTree,
  staged,
  gitError,
  notice,
  onReview,
  onUndo,
  onForget,
  onOpenFile,
  onGitAction,
  onRefresh,
  busy = false,
  disabled = false,
}: ReviewPaneNextProps) {
  const [forgettingId, setForgettingId] = useState('');
  const [query, setQuery] = useState('');
  const [openPatches, setOpenPatches] = useState<ReadonlySet<string>>(new Set());

  const mutatingDisabled = busy || disabled;
  const navDisabled = disabled;

  const pending = changes.filter((change) => !change.applied && !change.conflict);
  const conflicts = changes.filter((change) => change.conflict);
  const applied = changes.filter((change) => change.applied && !change.conflict);

  const branch = workingTree?.branch || staged?.branch || '';
  const totals = workingTree ?? staged;
  const filter = query.trim().toLowerCase();

  function togglePatch(key: string) {
    setOpenPatches((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function renderChange(change: ChangeView) {
    return (
      <ChangeRow
        key={change.id}
        change={change}
        mutatingDisabled={mutatingDisabled}
        navDisabled={navDisabled}
        confirmingForget={forgettingId === change.id}
        onReview={onReview}
        onUndo={onUndo}
        onAskForget={setForgettingId}
        onKeepForget={() => setForgettingId('')}
        onForget={(id) => {
          onForget(id);
          setForgettingId('');
        }}
        onOpenFile={onOpenFile}
      />
    );
  }

  function renderGitList(
    title: string,
    summary: GitSummary | null,
    stagedList: boolean,
  ) {
    const files = summary
      ? summary.files.filter(
          (file) => !filter || file.path.toLowerCase().includes(filter),
        )
      : [];
    return (
      <section
        className="cn-review__git-list"
        aria-label={stagedList ? 'Staged Git changes' : 'Working-tree Git changes'}
      >
        <h3 className="cn-review__subheading">{title}</h3>
        {!summary ? (
          !gitError && (
            <p className="cn-review__empty" role="status">
              Reading Git changes…
            </p>
          )
        ) : files.length === 0 ? (
          <p className="cn-review__empty" role="status">
            {filter
              ? 'No changed files match your filter.'
              : stagedList
                ? 'No staged changes.'
                : 'No working-tree changes.'}
          </p>
        ) : (
          files.map((file) => (
            <GitFileRow
              key={`${stagedList ? 'staged' : 'working'}:${file.path}`}
              file={file}
              stagedList={stagedList}
              mutatingDisabled={mutatingDisabled}
              navDisabled={navDisabled}
              open={openPatches.has(
                `${stagedList ? 'staged' : 'working'}:${file.path}`,
              )}
              onToggleOpen={togglePatch}
              onOpenFile={onOpenFile}
              onGitAction={onGitAction}
            />
          ))
        )}
        {stagedList && summary && (
          <CommitForm
            summary={summary}
            mutatingDisabled={mutatingDisabled}
            onGitAction={onGitAction}
          />
        )}
      </section>
    );
  }

  return (
    <section className="cn-review" aria-label="Review">
      <header className="cn-review__head">
        <strong>Review</strong>
        <button
          type="button"
          className="cn-review__icon-button"
          onClick={onRefresh}
          disabled={mutatingDisabled}
          aria-label="Refresh review"
        >
          <RefreshCw size={16} aria-hidden />
        </button>
      </header>

      <section className="cn-review__changes" aria-label="File edits for review">
        <h2 className="cn-review__heading">
          Proposed edits{pending.length > 0 && ` (${pending.length})`}
        </h2>
        {pending.length === 0 ? (
          <p className="cn-review__empty" role="status">
            No proposed edits.
          </p>
        ) : (
          pending.map(renderChange)
        )}
        {conflicts.length > 0 && (
          <details className="cn-review__group" open>
            <summary>Interrupted edits needing inspection ({conflicts.length})</summary>
            {conflicts.map(renderChange)}
          </details>
        )}
        {applied.length > 0 && (
          <details className="cn-review__group">
            <summary>Applied edits ({applied.length})</summary>
            {applied.map(renderChange)}
          </details>
        )}
      </section>

      <section className="cn-review__git" aria-label="Git changes">
        <div className="cn-review__git-head">
          <h2 className="cn-review__heading">Git changes</h2>
          {branch && (
            <span className="cn-review__branch">
              <GitBranch size={14} aria-hidden /> {branch}
            </span>
          )}
          {totals && (
            <span
              className="cn-review__totals"
              aria-label={
                workingTree
                  ? `Working tree: ${workingTree.additions} added, ${workingTree.deletions} removed`
                  : `${totals.additions} added, ${totals.deletions} removed`
              }
            >
              <b>+{totals.additions}</b> <em>-{totals.deletions}</em>
            </span>
          )}
        </div>

        <input
          type="search"
          className="cn-review__filter"
          aria-label="Filter changed files"
          placeholder="Filter changed files"
          value={query}
          disabled={navDisabled}
          onChange={(event) => setQuery(event.target.value)}
        />

        {gitError && (
          <p className="cn-review__git-error" role="alert">
            {gitError}
          </p>
        )}
        {notice?.error && (
          <p className="cn-review__git-error" role="alert">
            {notice.error}
          </p>
        )}
        {notice?.status && (
          <p className="cn-review__empty" role="status">
            {notice.status}
          </p>
        )}

        {renderGitList('Working tree', workingTree, false)}
        {renderGitList('Staged in Git', staged, true)}
      </section>
    </section>
  );
}
