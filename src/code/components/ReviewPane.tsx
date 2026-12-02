import { GitBranch, RefreshCw } from 'lucide-react';
import DiffFile from './DiffFile';
import type { GitSummary } from '../types';

interface Props {
  summary: GitSummary | null;
  error: string;
  onRefresh: () => void;
}

export default function ReviewPane({ summary, error, onRefresh }: Props) {
  return (
    <div className="code-review-pane">
      <header className="code-review-head">
        <strong>Working tree</strong>
        {summary?.branch && (
          <span className="code-review-branch">
            <GitBranch size={14} /> {summary.branch}
          </span>
        )}
        {summary && (
          <span className="code-review-totals">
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
      {error && (
        <p className="code-review-error" role="status">
          {error}
        </p>
      )}
      <div className="code-review-body">
        {summary?.files.length ? (
          summary.files.map((file) => <DiffFile key={file.path} file={file} />)
        ) : (
          <p className="code-review-empty">
            {summary
              ? 'No local changes to review.'
              : 'Open a Git project to review its working tree.'}
          </p>
        )}
      </div>
    </div>
  );
}
