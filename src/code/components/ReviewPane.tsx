import { useState } from 'react';
import { ChevronDown, GitBranch, GitCommitHorizontal, MoreHorizontal, UploadCloud } from 'lucide-react';
import DiffFile from './DiffFile';
import type { GitSummary } from '../types';

interface Props {
  summary: GitSummary | null;
  error: string;
  onRefresh: () => void;
}

export default function ReviewPane({ summary, error, onRefresh }: Props) {
  const [menu, setMenu] = useState(false);
  return (
    <div className="code-review-pane">
      <header className="code-review-head">
        <button className="code-review-tab">Review</button>
        <span className="code-review-branch">
          <GitBranch size={14} /> {summary?.branch || 'no branch'} <ChevronDown size={12} />
        </span>
        <span className="code-review-totals">
          <b>+{summary?.additions ?? 0}</b> <em>-{summary?.deletions ?? 0}</em>
        </span>
        <button onClick={onRefresh} aria-label="Refresh diff" className="code-review-refresh">
          <MoreHorizontal size={16} />
        </button>
        <div className="code-git-menu-wrap">
          <button className="code-git-action" onClick={() => setMenu(!menu)}>
            <GitCommitHorizontal size={14} /> Commit <ChevronDown size={12} />
          </button>
          {menu && (
            <div className="code-git-menu">
              <button disabled title="Commits are not available in this build">Commit</button>
              <button disabled title="Push is not available in this build">
                <UploadCloud size={13} /> Push
              </button>
            </div>
          )}
        </div>
        <button className="code-git-action" disabled title="Pull requests are not available in this build">
          Open PR
        </button>
      </header>
      <div className="code-review-branch-line">
        <span>{summary?.branch || 'workspace'}</span>
        <span>→</span>
        <span>{summary?.upstream || 'origin/' + (summary?.branch || 'main')}</span>
      </div>
      {error && <p className="code-review-error">{error}</p>}
      <div className="code-review-body">
        {summary?.files.length ? (
          summary.files.map((file) => <DiffFile key={file.path} file={file} />)
        ) : (
          <p className="code-review-empty">No local changes to review.</p>
        )}
      </div>
    </div>
  );
}
