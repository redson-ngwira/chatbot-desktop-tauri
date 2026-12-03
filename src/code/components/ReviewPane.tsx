import { useState } from 'react';
import { GitBranch, RefreshCw } from 'lucide-react';
import DiffFile from './DiffFile';
import GitCommit from './GitCommit';
import type { GitAction, GitView } from '../hooks/useCodeGit';
import type { GitSummary } from '../types';

interface Props {
  summary: GitSummary | null;
  error: string;
  view: GitView;
  onView: (view: GitView) => void;
  onRefresh: () => void;
  onOpenFile: (path: string) => void;
  disabled: boolean;
  notice?: { error?: string; status?: string };
  onAction: (action: GitAction) => Promise<boolean>;
}

export default function ReviewPane({ summary, error, view, onView, onRefresh, onOpenFile, disabled, notice, onAction }: Props) {
  const [query, setQuery] = useState('');
  const files = summary?.files.filter((file) =>
    file.path.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <section className="code-review-pane" aria-label="Git changes">
      <header className="code-review-head">
        <strong>Git changes</strong>
        {summary?.branch && (
          <span className="code-review-branch">
            <GitBranch size={14} aria-hidden /> {summary.branch}
          </span>
        )}
        {summary && (
          <span
            className="code-review-totals"
            aria-label={`${summary.additions} added, ${summary.deletions} removed`}
          >
            <b>+{summary.additions}</b> <em>-{summary.deletions}</em>
          </span>
        )}
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh Git changes"
          className="code-review-refresh"
        >
          <RefreshCw size={16} aria-hidden />
        </button>
      </header>
      <div className="code-git-filters">
        <div role="group" aria-label="Git comparison">
          <button type="button" aria-pressed={view === 'working'} onClick={() => onView('working')}>
            Working tree
          </button>
          <button type="button" aria-pressed={view === 'staged'} onClick={() => onView('staged')}>
            Staged in Git
          </button>
        </div>
        <input
          type="search"
          aria-label="Filter changed files"
          placeholder="Filter changed files"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {error && (
        <p className="code-review-error" role="status">
          {error}
        </p>
      )}
      {notice?.error && <p className="code-review-error" role="alert">{notice.error}</p>}
      {notice?.status && <p className="code-review-empty" role="status">{notice.status}</p>}
      {view === 'staged' && summary && <GitCommit summary={summary} disabled={disabled}
        onAction={onAction} />}
      <div className="code-review-body">
        {files?.length
          ? files.map((file) => (
              <DiffFile key={`${view}:${file.path}`} file={file} onOpen={onOpenFile}
                staged={view === 'staged'} disabled={disabled}
                onToggleStage={(path) => void onAction({ type: view === 'staged' ? 'unstage' : 'stage', path })} />
            ))
          : !error && (
              <p className="code-review-empty">
                {!summary
                  ? 'Reading Git changes…'
                  : query
                    ? 'No changed files match your filter.'
                    : 'No changes in this view.'}
              </p>
            )}
      </div>
    </section>
  );
}
