import { useId, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  Minus,
  Plus,
} from 'lucide-react';
import { PatchView } from './DiffView';
import type { GitAction, GitFile, GitSummary } from '../../bridge/types';

export interface GitChangesNextProps {
  workingTree: GitSummary | null;
  staged: GitSummary | null;
  gitError?: string | null;
  notice?: { error?: string; status?: string } | null;
  mutatingDisabled: boolean;
  navDisabled: boolean;
  onOpenFile: (path: string) => void;
  onGitAction: (action: GitAction) => Promise<boolean> | boolean;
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

export default function GitChangesNext({
  workingTree,
  staged,
  gitError,
  notice,
  mutatingDisabled,
  navDisabled,
  onOpenFile,
  onGitAction,
}: GitChangesNextProps) {
  const [query, setQuery] = useState('');
  const [openPatches, setOpenPatches] = useState<ReadonlySet<string>>(new Set());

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
  );
}
