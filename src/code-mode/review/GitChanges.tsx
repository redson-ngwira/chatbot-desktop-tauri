// Git working-tree state (R-06/R-07/R-14): status via
// `code_git_status`, per-file expandable unified diff and
// stage/unstage toggles via `code_git_action`, +/− stats per file.
// This section is visibly separate from journalled proposals and
// says so (R-06). Git diffs here are the host's unified diff text —
// a distinct derivation, never a substitute for journalled hunks.
// Every toggle refetches status (R-16); binary rows are named rows
// with Open, never a fake diff.

import { useCallback, useEffect, useState } from 'react';
import { codeGitAction, codeGitStatus } from '../bridge/ports/versioning.ts';
import type { GitActionRequest, GitActionResult, GitFileChange, GitSummary } from '../bridge/shapes/versioning.ts';
import { diffAvailability, flagsForChange, isBinaryChange, toggleForChange } from './versioningModel.ts';
import './review.css';

export type GitActionFn = (root: string, action: GitActionRequest) => Promise<GitActionResult>;

export const defaultGitAction: GitActionFn = (root, action) => codeGitAction({ root, action });

export interface GitChangesProps {
  root?: string;
  /** Controlled status (owner-refetched). Omit with `root` to self-fetch. */
  summary?: GitSummary | null;
  loading?: boolean;
  error?: string | null;
  onRetry?(): void;
  /** Called after a toggle/commit so the owner refetches status. */
  onChanged?(): void | Promise<void>;
  /** Injectable seam; defaults to the bridge `code_git_action` port. */
  onGitAction?: GitActionFn;
  /** Open a named binary/generated row externally (R-14). */
  onOpenFile?(path: string): void;
}

type Notice = { kind: 'status' | 'alert'; text: string };

function errText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message !== '' ? error.message : fallback;
}

function statsLabel(change: GitFileChange): string {
  if (change.added === null && change.deleted === null) return 'binary';
  return `+${change.added ?? 0} −${change.deleted ?? 0}`;
}

export function GitChanges(props: GitChangesProps) {
  const controlled = props.summary !== undefined;
  const [internal, setInternal] = useState<GitSummary | null>(null);
  const [fetchLoading, setFetchLoading] = useState(!controlled);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyPath, setBusyPath] = useState<string | null>(null);
  const [diffs, setDiffs] = useState<Record<string, string>>({});
  const [openDiff, setOpenDiff] = useState<string | null>(null);

  const summary = props.summary ?? internal;
  const loading = props.loading ?? fetchLoading;
  const error = props.error ?? fetchError;
  const actionFn = props.onGitAction ?? defaultGitAction;

  const refetch = useCallback(async () => {
    if (controlled) { await props.onChanged?.(); return; }
    if (props.root === undefined) return;
    setInternal(await codeGitStatus({ root: props.root }));
  }, [controlled, props.onChanged, props.root]);

  useEffect(() => {
    if (controlled || props.root === undefined) { setFetchLoading(false); return; }
    let cancelled = false;
    setFetchLoading(true);
    codeGitStatus({ root: props.root })
      .then((next) => { if (!cancelled) { setInternal(next); setFetchError(null); } })
      .catch((cause: unknown) => {
        if (!cancelled) setFetchError(errText(cause, 'Could not load git status.'));
      })
      .finally(() => { if (!cancelled) setFetchLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlled, props.root]);

  const runAction = async (action: GitActionRequest, path: string | null): Promise<GitActionResult | null> => {
    if (props.root === undefined) {
      setNotice({ kind: 'alert', text: 'Git actions need a project root — none is wired for this pane.' });
      return null;
    }
    setBusyPath(path);
    try {
      const result = await actionFn(props.root, action);
      if (!result.success) {
        setNotice({
          kind: 'alert',
          text: `Git ${action.kind} refused: ${result.stderr.trim() || result.stdout.trim() || 'no details from git'}`,
        });
        return result;
      }
      return result;
    } catch (cause) {
      setNotice({ kind: 'alert', text: `Git ${action.kind} failed: ${errText(cause, 'git action failed')}` });
      return null;
    } finally {
      setBusyPath(null);
    }
  };

  const refetchAfter = async () => {
    try { await refetch(); } catch (cause) {
      setNotice({ kind: 'alert', text: `Status refetch failed: ${errText(cause, 'git status unreachable')}` });
    }
  };

  const toggle = async (change: GitFileChange) => {
    const decision = toggleForChange(change);
    if (!decision.enabled || busyPath !== null) return;
    const result = await runAction({ kind: decision.kind, paths: [change.path] }, change.path);
    if (result?.success) {
      setNotice({ kind: 'status', text: `${decision.label === 'Stage' ? 'Staged' : 'Unstaged'} ${change.path}. Status refetched.` });
      await refetchAfter();
    }
  };

  const expandDiff = async (change: GitFileChange) => {
    if (openDiff === change.path) { setOpenDiff(null); return; }
    if (diffs[change.path] !== undefined) { setOpenDiff(change.path); return; }
    const flags = flagsForChange(change);
    const result = await runAction(
      { kind: 'diff', path: change.path, staged: flags.staged },
      change.path,
    );
    if (result !== null) {
      setDiffs((prev) => ({ ...prev, [change.path]: result.stdout }));
      setOpenDiff(change.path);
    }
  };

  const renderChange = (change: GitFileChange) => {
    const flags = flagsForChange(change);
    const toggleDecision = toggleForChange(change);
    const diff = diffAvailability(change);
    const binary = isBinaryChange(change);
    const busy = busyPath === change.path;
    const displayPath = flags.renamed && change.origPath !== null
      ? `${change.origPath} → ${change.path}`
      : change.path;
    return (
      <article key={`${change.path}-${change.index}-${change.worktree}`}
        className={`cm-review-git-row${flags.conflicted ? ' cm-review-git-row--conflict' : ''}`}
        aria-label={displayPath}>
        <span className="cm-review-path" title={displayPath}>{displayPath}</span>
        <span className="cm-review-badge">{change.kind}</span>
        <span className="cm-review-stats">{statsLabel(change)}</span>
        {flags.staged ? <span className="cm-review-badge cm-review-badge--staged">staged</span> : null}
        {flags.unstaged ? <span className="cm-review-badge cm-review-badge--dirty">unstaged changes</span> : null}
        {flags.untracked ? <span className="cm-review-badge">untracked</span> : null}
        {flags.conflicted ? <span className="cm-review-badge cm-review-badge--inexact">conflicted</span> : null}
        <span className="cm-review-spacer" />
        {binary && props.onOpenFile !== undefined ? (
          <button type="button" className="cm-review-btn" onClick={() => props.onOpenFile?.(change.path)}>
            Open
          </button>
        ) : null}
        <button type="button" className="cm-review-btn"
          disabled={!diff.enabled || busy}
          title={diff.enabled ? 'Show unified diff from git' : diff.reason}
          onClick={() => void expandDiff(change)}>
          {openDiff === change.path ? 'Hide diff' : 'Diff'}
        </button>
        <button type="button" className="cm-review-btn"
          disabled={!toggleDecision.enabled || busy || props.root === undefined}
          title={toggleDecision.enabled ? undefined : toggleDecision.reason}
          onClick={() => void toggle(change)}>
          {toggleDecision.label}
        </button>
        {busy ? <span role="status">Working…</span> : null}
        {openDiff === change.path && diffs[change.path] !== undefined ? (
          <pre className="cm-review-git-diff" aria-label={`Unified diff for ${change.path}`}>
            {diffs[change.path]?.split('\n').map((line, i) => (
              <span key={i}
                className={line.startsWith('+') && !line.startsWith('+++') ? 'cm-review-diff-add'
                  : line.startsWith('-') && !line.startsWith('---') ? 'cm-review-diff-del'
                    : line.startsWith('@@') ? 'cm-review-diff-hunk' : undefined}>
                {line}{'\n'}
              </span>
            ))}
          </pre>
        ) : null}
        {openDiff === change.path && diffs[change.path] === '' ? (
          <p className="cm-review-note" role="status">Git returned no diff text for {change.path}.</p>
        ) : null}
      </article>
    );
  };

  let body: React.ReactNode;
  if (loading) {
    body = <p className="cm-review-state" role="status">Loading git status…</p>;
  } else if (error !== null && error !== '') {
    body = (
      <div className="cm-review-state" role="alert">
        <p>{error}</p>
        {props.onRetry !== undefined ? (
          <button type="button" className="cm-review-btn" onClick={props.onRetry}>Retry</button>
        ) : null}
      </div>
    );
  } else if (summary === null) {
    body = (
      <div className="cm-review-state" role="status">
        <p>No git status loaded. Refresh to read the working tree of this project.</p>
        <button type="button" className="cm-review-btn" onClick={() => void refetchAfter()}>Refresh</button>
      </div>
    );
  } else if (!summary.isRepo) {
    body = (
      <p className="cm-review-state" role="status">
        Not a git repository — git status, staging, and commit are unavailable for this folder.
      </p>
    );
  } else if (summary.changes.length === 0) {
    body = (
      <div className="cm-review-state" role="status">
        <p>Working tree clean — no staged, unstaged, or untracked changes.</p>
        <button type="button" className="cm-review-btn" onClick={() => void refetchAfter()}>Refresh</button>
      </div>
    );
  } else {
    body = <div className="cm-review-git-list">{summary.changes.map(renderChange)}</div>;
  }

  return (
    <section className="cm-review-pane cm-review-pane--git" aria-label="Git changes (working tree)">
      <header className="cm-review-head">
        <div>
          <h3>Git changes</h3>
          <p className="cm-review-trust">Git working-tree state — separate from the journalled proposals above. Git shows what is on disk now; proposals show a journalled diff not yet applied. The two are never merged.</p>
          {summary?.isRepo === true ? (
            <p className="cm-review-note" role="status">
              Branch {summary.branch ?? '(detached)'}{summary.upstream !== null ? ` · upstream ${summary.upstream}` : ''}
              {summary.ahead !== null ? ` · ahead ${summary.ahead}` : ''}{summary.behind !== null ? ` · behind ${summary.behind}` : ''}
              {' · '}{summary.stagedCount} staged · {summary.unstagedCount} unstaged · {summary.untrackedCount} untracked
              {summary.conflictedCount > 0 ? ` · ${summary.conflictedCount} conflicted` : ''}
              {summary.addedLines !== null && summary.deletedLines !== null ? ` · +${summary.addedLines} −${summary.deletedLines}` : ' · line totals unavailable (binary changes present)'}
            </p>
          ) : null}
        </div>
      </header>
      {summary !== null && summary.conflictedCount > 0 ? <p className="cm-review-conflict-note" role="alert">{summary.conflictedCount} conflicted file(s) — resolve them in git before committing; staging and commit stay refused for conflicted paths.</p> : null}
      {summary !== null && summary.unstagedCount > 0 ? <p className="cm-review-note" role="status">Unstaged changes are not committed until staged — Commit only includes staged files.</p> : null}
      {notice !== null ? <p className="cm-review-notice" role={notice.kind}>{notice.text}</p> : null}
      {body}
    </section>
  );
}
