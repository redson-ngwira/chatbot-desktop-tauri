// Pull-request handoff context (R-11): pinned branch + commit SHA
// + remote are ALWAYS displayed when a context exists; Open goes
// through `code_open_pull_request` via the injectable seam
// (default: bridge port). No PR polling is invented — the panel
// shows the pinned context from the last manual refresh only.

import { useCallback, useEffect, useState } from 'react';
import { codeOpenPullRequest, codePullRequestContext } from '../bridge/ports/versioning.ts';
import type { OpenPullRequestResult, PullRequestContext } from '../bridge/shapes/versioning.ts';
import { prDisabledReasonText, remoteLabel, shortSha } from './versioningModel.ts';
import './review.css';

export type OpenPullRequestFn = (root: string) => Promise<OpenPullRequestResult>;

export const defaultOpenPullRequest: OpenPullRequestFn = (root) => codeOpenPullRequest({ root });

export interface PullRequestPanelProps {
  root?: string;
  /** Controlled pinned context. Omit with `root` to self-fetch. */
  context?: PullRequestContext | null;
  loading?: boolean;
  error?: string | null;
  onRetry?(): void;
  onOpenPullRequest?: OpenPullRequestFn;
}

type Notice = { kind: 'status' | 'alert'; text: string };

function errText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message !== '' ? error.message : fallback;
}

export function PullRequestPanel(props: PullRequestPanelProps) {
  const controlled = props.context !== undefined;
  const [internal, setInternal] = useState<PullRequestContext | null>(null);
  const [fetchLoading, setFetchLoading] = useState(!controlled);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);

  const context = props.context ?? internal;
  const loading = props.loading ?? fetchLoading;
  const error = props.error ?? fetchError;
  const openFn = props.onOpenPullRequest ?? defaultOpenPullRequest;

  const refetch = useCallback(async () => {
    if (controlled || props.root === undefined) return;
    setInternal(await codePullRequestContext({ root: props.root }));
  }, [controlled, props.root]);

  useEffect(() => {
    if (controlled || props.root === undefined) { setFetchLoading(false); return; }
    let cancelled = false;
    setFetchLoading(true);
    codePullRequestContext({ root: props.root })
      .then((next) => { if (!cancelled) { setInternal(next); setFetchError(null); } })
      .catch((cause: unknown) => {
        if (!cancelled) setFetchError(errText(cause, 'Could not load pull-request context.'));
      })
      .finally(() => { if (!cancelled) setFetchLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlled, props.root]);

  const refresh = () => {
    void refetch().catch((cause: unknown) =>
      setNotice({ kind: 'alert', text: `Refresh failed: ${errText(cause, 'PR context unreachable')}` }));
  };

  const open = async () => {
    if (context === null || !context.canOpen || busy) return;
    if (props.root === undefined) {
      setNotice({ kind: 'alert', text: 'Opening a PR needs a project root — none is wired for this pane.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const result = await openFn(props.root);
      setNotice({ kind: 'status', text: `Opened ${result.url} (pinned ${context.branch ?? 'detached'} @ ${shortSha(context.headSha)}).` });
    } catch (cause) {
      setNotice({
        kind: 'alert',
        text: `Open PR failed: ${errText(cause, 'the host could not open the PR page')}. The pinned context below is unchanged.`,
      });
    } finally {
      setBusy(false);
    }
  };

  const disabledReason = context !== null ? prDisabledReasonText(context) : null;

  return (
    <section className="cm-review-pane cm-review-pane--pr" aria-label="Pull request">
      <header className="cm-review-head">
        <div>
          <h3>Pull request</h3>
          <p className="cm-review-trust">
            Pinned handoff context: branch, commit, and remote as of the last refresh.
            This panel never polls PR state — refresh to re-pin.
          </p>
        </div>
        <span className="cm-review-spacer" />
        <button type="button" className="cm-review-btn" onClick={refresh}>Refresh context</button>
      </header>
      {notice !== null ? <p className="cm-review-notice" role={notice.kind}>{notice.text}</p> : null}
      {loading ? (
        <p className="cm-review-state" role="status">Loading pinned PR context…</p>
      ) : error !== null && error !== '' ? (
        <div className="cm-review-state" role="alert">
          <p>{error}</p>
          {props.onRetry !== undefined ? (
            <button type="button" className="cm-review-btn" onClick={props.onRetry}>Retry</button>
          ) : (
            <button type="button" className="cm-review-btn" onClick={refresh}>Retry</button>
          )}
        </div>
      ) : context === null ? (
        <div className="cm-review-state" role="status">
          <p>No PR context loaded yet — refresh pins the current branch, commit SHA, and remote here.</p>
          <button type="button" className="cm-review-btn" onClick={refresh}>Refresh context</button>
        </div>
      ) : (
        <>
          <dl className="cm-review-pr-pins">
            <div>
              <dt>Branch</dt>
              <dd>{context.branch ?? '(detached HEAD — no branch)'}</dd>
            </div>
            <div>
              <dt>Commit</dt>
              <dd title={context.headSha ?? undefined}>
                {context.headSha !== null ? shortSha(context.headSha) : '—'}
                {context.headSha !== null ? <span className="cm-review-pr-sha-full"> ({context.headSha})</span> : null}
              </dd>
            </div>
            <div>
              <dt>Upstream</dt>
              <dd>{context.upstream ?? '—'}</dd>
            </div>
            <div>
              <dt>Remote</dt>
              <dd>{remoteLabel(context.remote, context.remoteName)}</dd>
            </div>
            <div>
              <dt>Base branch</dt>
              <dd>{context.baseBranch ?? '—'}</dd>
            </div>
          </dl>
          <div className="cm-review-pr-actions">
            <button type="button" className="cm-review-btn cm-review-btn--primary"
              disabled={!context.canOpen || busy || props.root === undefined}
              title={disabledReason ?? 'Open the pull-request page for the pinned branch'}
              aria-describedby={disabledReason !== null ? 'cm-pr-disabled-reason' : undefined}
              onClick={() => void open()}>
              {busy ? 'Opening…' : 'Open pull request'}
            </button>
            {disabledReason !== null ? (
              <span id="cm-pr-disabled-reason" className="cm-review-note" role="status">
                {disabledReason}
              </span>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
