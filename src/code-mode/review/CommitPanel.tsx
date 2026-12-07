// Commit panel (R-08): MANUAL message input + commit via
// `code_git_action`, disabled with stated reasons, status refetched
// on success. Never auto-commits, never stages. Generate-from-diff
// is R-22, sequenced to F21 after the session model-call policy
// seam — deliberately not built here.

import { useState } from 'react';
import { codeGitAction } from '../bridge/ports/versioning.ts';
import type { GitActionResult, GitSummary } from '../bridge/shapes/versioning.ts';
import { decideCommit } from './versioningModel.ts';
import './review.css';

export type CommitFn = (root: string, message: string) => Promise<GitActionResult>;

export const defaultCommit: CommitFn = (root, message) =>
  codeGitAction({ root, action: { kind: 'commit', message } });

export interface CommitPanelProps {
  root?: string;
  /** Last refetched git status (GitChanges owns the fetch). */
  summary?: GitSummary | null;
  /** Injectable seam; defaults to the bridge `code_git_action` port. */
  onCommit?: CommitFn;
  /** Called after a successful commit so the owner refetches status (R-16). */
  onCommitted?(result: GitActionResult): void | Promise<void>;
}

type Notice = { kind: 'status' | 'alert'; text: string };

export function CommitPanel(props: CommitPanelProps) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const decision = decideCommit({ summary: props.summary ?? null }, message);
  const commitFn = props.onCommit ?? defaultCommit;
  const reasonsId = 'cm-commit-reasons';

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!decision.canCommit || busy) return;
    if (props.root === undefined) {
      setNotice({ kind: 'alert', text: 'Commit needs a project root — none is wired for this pane.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const result = await commitFn(props.root, message.trim());
      if (!result.success) {
        setNotice({
          kind: 'alert',
          text: `Commit refused by git: ${result.stderr.trim() || result.stdout.trim() || 'no details from git'}. Your message is untouched.`,
        });
        return;
      }
      setMessage('');
      setNotice({ kind: 'status', text: 'Committed. Git status is being refetched.' });
      await props.onCommitted?.(result);
    } catch (cause) {
      setNotice({
        kind: 'alert',
        text: `Commit failed: ${cause instanceof Error && cause.message !== '' ? cause.message : 'git action failed'}. Your message is untouched.`,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="cm-review-pane cm-review-pane--commit" aria-label="Commit">
      <header className="cm-review-head">
        <div>
          <h3>Commit</h3>
          <p className="cm-review-note">
            {decision.stagedCount} staged file(s)
            {decision.unstagedCount > 0
              ? ` · ${decision.unstagedCount} unstaged change(s) stay uncommitted until staged`
              : ' · working tree otherwise clean'}
            {' '}· committing never stages anything for you.
          </p>
        </div>
      </header>
      <form className="cm-review-commit-form" onSubmit={(e) => void submit(e)}>
        <label className="cm-review-sr" htmlFor="cm-commit-message">Commit message</label>
        <input id="cm-commit-message" type="text" placeholder="Commit message (write it yourself)"
          value={message} disabled={busy}
          aria-describedby={decision.canCommit ? undefined : reasonsId}
          onChange={(e) => setMessage(e.target.value)} />
        <button type="submit" className="cm-review-btn cm-review-btn--primary"
          disabled={!decision.canCommit || busy || props.root === undefined}
          aria-describedby={decision.canCommit ? undefined : reasonsId}>
          {busy ? 'Committing…' : 'Commit'}
        </button>
      </form>
      {!decision.canCommit || props.root === undefined ? (
        <ul id={reasonsId} className="cm-review-reasons">
          {decision.reasons.map((reason) => <li key={reason}>{reason}</li>)}
          {props.root === undefined ? <li>Commit needs a project root — none is wired for this pane.</li> : null}
        </ul>
      ) : null}
      {props.summary?.conflictedCount !== undefined && props.summary !== null && props.summary.conflictedCount > 0 ? (
        <p className="cm-review-note" role="alert">
          Conflicted files are present — resolve them in git; commit may refuse until the index is clean.
        </p>
      ) : null}
      {notice !== null ? <p className="cm-review-notice" role={notice.kind}>{notice.text}</p> : null}
    </section>
  );
}
