import { useState } from 'react';
import { GitCommitHorizontal } from 'lucide-react';
import type { GitSummary } from '../types';
import type { GitAction } from '../hooks/useCodeGit';

export default function GitCommit({
  summary, disabled, onAction,
}: {
  summary: GitSummary;
  disabled: boolean;
  onAction: (action: GitAction) => Promise<boolean>;
}) {
  const [message, setMessage] = useState('');
  const snapshot = summary.commitSnapshot;

  if (summary.hiddenStagedFiles) {
    return <p className="code-review-error" role="status">
      Review can display only part of the Git index. Use Terminal to review and commit all staged files.
    </p>;
  }
  if (!snapshot) {
    return summary.files.length ? (
      <p className="code-review-error" role="status">
        A commit requires a branch and a current, conflict-free Git index.
      </p>
    ) : null;
  }
  return (
    <form className="code-git-commit" onSubmit={async (event) => {
      event.preventDefault();
      if (disabled || !message.trim()) return;
      if (await onAction({ type: 'commit', snapshot, message })) setMessage('');
    }}>
      <label htmlFor="code-git-commit-message">Commit message</label>
      <textarea id="code-git-commit-message" value={message} maxLength={4096}
        rows={2} disabled={disabled} onChange={(event) => setMessage(event.target.value)}
        placeholder="Describe the staged changes" />
      <button type="submit" disabled={disabled || !message.trim()}>
        <GitCommitHorizontal size={15} aria-hidden /> Commit staged changes
      </button>
    </form>
  );
}
