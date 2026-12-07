// Worktree panel (R-09/R-10/R-20): list via `code_worktrees`,
// current marked, switch via `code_switch_worktree` guarded by
// busy/dirty state with the reason spoken. Creation is DISABLED
// with the pending P14 contract named — the proposed create
// command is unregistered and is never called from this folder.
// The cleanup regime is stated in words (refuse-removal-while-
// bound-or-dirty + per-repo cap; aged sweeping REJECTED).

import { useCallback, useEffect, useState } from 'react';
import { codeSwitchWorktree, codeWorktrees } from '../bridge/ports/versioning.ts';
import type { WorktreeInfo, WorktreeSwitchResult } from '../bridge/shapes/versioning.ts';
import {
  WORKTREE_CLEANUP_TEXT, WORKTREE_CREATE_DISABLED_REASON,
  WORKTREE_RELATIVE_PATH_WARNING, WORKTREE_SETUP_TEXT,
  decideWorktreeSwitch, shortSha,
} from './versioningModel.ts';
import './review.css';

export type SwitchWorktreeFn = (root: string, target: string, editorDirty?: boolean) => Promise<WorktreeSwitchResult>;

export const defaultSwitchWorktree: SwitchWorktreeFn = (root, target, editorDirty) =>
  codeSwitchWorktree({ root, target, editorDirty });

export interface WorktreePanelProps {
  root?: string;
  /** Current root (defaults to `root`); the matching row is marked current. */
  currentRoot?: string;
  worktrees?: WorktreeInfo[] | null;
  loading?: boolean;
  error?: string | null;
  onRetry?(): void;
  /** A run is active — guarded switch refuses with the reason spoken (R-09). */
  runActive?: boolean;
  /** Editor holds unsaved changes — guarded switch refuses (B5). */
  editorDirty?: boolean;
  /** Per-repo worktree cap for the cleanup-regime display, when the host publishes it. */
  perRepoCap?: number | null;
  onSwitchWorktree?: SwitchWorktreeFn;
  onSwitched?(result: WorktreeSwitchResult): void;
}

type Notice = { kind: 'status' | 'alert'; text: string };

function errText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message !== '' ? error.message : fallback;
}

export function WorktreePanel(props: WorktreePanelProps) {
  const controlled = props.worktrees !== undefined;
  const [internal, setInternal] = useState<WorktreeInfo[]>([]);
  const [fetchLoading, setFetchLoading] = useState(!controlled);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyPath, setBusyPath] = useState<string | null>(null);

  const worktrees = props.worktrees ?? internal;
  const currentRoot = props.currentRoot ?? props.root;
  const loading = props.loading ?? fetchLoading;
  const error = props.error ?? fetchError;
  const switchFn = props.onSwitchWorktree ?? defaultSwitchWorktree;

  const refetch = useCallback(async () => {
    if (controlled || props.root === undefined) return;
    setInternal(await codeWorktrees({ root: props.root }));
  }, [controlled, props.root]);

  useEffect(() => {
    if (controlled || props.root === undefined) { setFetchLoading(false); return; }
    let cancelled = false;
    setFetchLoading(true);
    codeWorktrees({ root: props.root })
      .then((next) => { if (!cancelled) { setInternal(next); setFetchError(null); } })
      .catch((cause: unknown) => {
        if (!cancelled) setFetchError(errText(cause, 'Could not list worktrees.'));
      })
      .finally(() => { if (!cancelled) setFetchLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlled, props.root]);

  const switchTo = async (worktree: WorktreeInfo) => {
    if (props.root === undefined) {
      setNotice({ kind: 'alert', text: 'Switching needs a project root — none is wired for this pane.' });
      return;
    }
    setBusyPath(worktree.path);
    setNotice(null);
    try {
      const result = await switchFn(props.root, worktree.path, props.editorDirty === true);
      setNotice({ kind: 'status', text: `Switched to ${result.path}. The host moved the session root to ${result.root}.` });
      props.onSwitched?.(result);
      await refetch().catch(() => undefined);
    } catch (cause) {
      setNotice({
        kind: 'alert',
        text: `Switch refused for ${worktree.path}: ${errText(cause, 'the host guard refused the switch')}. You stay in the current worktree.`,
      });
    } finally {
      setBusyPath(null);
    }
  };

  const renderRow = (worktree: WorktreeInfo) => {
    const isCurrent = currentRoot !== undefined && worktree.path === currentRoot;
    const decision = decideWorktreeSwitch(worktree, {
      currentRoot, runActive: props.runActive, editorDirty: props.editorDirty,
    });
    const busy = busyPath === worktree.path;
    return (
      <article key={worktree.path}
        className={`cm-review-wt-row${isCurrent ? ' cm-review-wt-row--current' : ''}`}
        aria-label={worktree.path}>
        <span className="cm-review-path" title={worktree.path}>{worktree.path}</span>
        <span className="cm-review-badge">{worktree.branch ?? (worktree.bare ? 'bare' : 'detached')}</span>
        <span className="cm-review-pin" title={worktree.headSha ?? undefined}>{shortSha(worktree.headSha)}</span>
        {isCurrent ? <span className="cm-review-badge cm-review-badge--phase">current</span> : null}
        {worktree.locked !== null ? <span className="cm-review-badge">locked: {worktree.locked}</span> : null}
        {worktree.prunable !== null ? <span className="cm-review-badge cm-review-badge--inexact">prunable: {worktree.prunable}</span> : null}
        <span className="cm-review-spacer" />
        <button type="button" className="cm-review-btn"
          disabled={!decision.allowed || busy || props.root === undefined}
          title={decision.allowed ? `Switch into ${worktree.path}` : decision.reason}
          aria-describedby={decision.allowed ? undefined : `cm-wt-reason-${worktree.path.replace(/[^a-z0-9]/gi, '-')}`}
          onClick={() => void switchTo(worktree)}>
          {busy ? 'Switching…' : 'Switch here'}
        </button>
        {!decision.allowed ? (
          <span id={`cm-wt-reason-${worktree.path.replace(/[^a-z0-9]/gi, '-')}`}
            className="cm-review-note" role={isCurrent ? undefined : 'status'}>
            {decision.reason}
          </span>
        ) : null}
      </article>
    );
  };

  let body: React.ReactNode;
  if (loading) {
    body = <p className="cm-review-state" role="status">Loading worktrees…</p>;
  } else if (error !== null && error !== '') {
    body = (
      <div className="cm-review-state" role="alert">
        <p>{error}</p>
        {props.onRetry !== undefined ? (
          <button type="button" className="cm-review-btn" onClick={props.onRetry}>Retry</button>
        ) : null}
      </div>
    );
  } else if (worktrees.length === 0) {
    body = (
      <div className="cm-review-state" role="status">
        <p>No worktrees reported for this repository — only the current checkout is in use.</p>
        <button type="button" className="cm-review-btn" onClick={() => void refetch().catch(() => undefined)}>Refresh</button>
      </div>
    );
  } else {
    body = <div className="cm-review-wt-list">{worktrees.map(renderRow)}</div>;
  }

  const cap = props.perRepoCap;
  return (
    <section className="cm-review-pane cm-review-pane--worktrees" aria-label="Worktrees">
      <header className="cm-review-head">
        <div>
          <h3>Worktrees</h3>
          <p className="cm-review-trust">
            Switching is guarded: an active run or unsaved editor changes refuse the switch
            with the reason spoken. The host re-checks the dirty guard at switch time.
          </p>
        </div>
        <span className="cm-review-spacer" />
        <button type="button" className="cm-review-btn"
          onClick={() => void refetch().catch((cause: unknown) =>
            setNotice({ kind: 'alert', text: `Refresh failed: ${errText(cause, 'worktree list unreachable')}` }))}>
          Refresh
        </button>
      </header>
      {notice !== null ? <p className="cm-review-notice" role={notice.kind}>{notice.text}</p> : null}
      {body}

      <fieldset className="cm-review-create" disabled aria-describedby="cm-wt-create-reason">
        <legend>Create worktree</legend>
        <label>Name <input type="text" placeholder="worktree name" disabled /></label>
        <label>Branch <input type="text" placeholder="new branch" disabled /></label>
        <label>Base ref <input type="text" placeholder="base ref" disabled /></label>
        <button type="button" className="cm-review-btn" disabled>Create worktree</button>
        <p id="cm-wt-create-reason" className="cm-review-note" role="status">
          {WORKTREE_CREATE_DISABLED_REASON}
        </p>
        <p className="cm-review-note">{WORKTREE_SETUP_TEXT}</p>
      </fieldset>

      <div className="cm-review-regime" aria-label="Worktree cleanup regime">
        <p role="status">{WORKTREE_CLEANUP_TEXT}</p>
        <p role="status">
          {cap !== null && cap !== undefined
            ? `Per-repo cap: at most ${cap} worktree(s) per repository — removal past the cap still respects the bound-or-dirty refusal above.`
            : 'Per-repo cap applies (host-configured) alongside the bound-or-dirty refusal above.'}
        </p>
        <p className="cm-review-note" role="status">{WORKTREE_RELATIVE_PATH_WARNING}</p>
      </div>
    </section>
  );
}
