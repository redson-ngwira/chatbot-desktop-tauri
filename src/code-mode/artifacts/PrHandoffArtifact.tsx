// PR-handoff card (A-16): pinned branch + commit SHA + remote
// ALWAYS displayed from the review PullRequestPanel context ref;
// actions stay disabled with stated reasons off-branch / without
// remote. No invented PR polling — state comes only from the
// pinned ref (refresh lives in Review, R-11/R-16).

import { useState } from 'react';
import { codeOpenPullRequest } from '../bridge/ports/versioning.ts';
import type { OpenPullRequestResult } from '../bridge/shapes/versioning.ts';
import { prDisabledReasonText, remoteLabel, shortSha } from '../review/versioningModel.ts';
import type { PrHandoffPayload } from './ArtifactRegistry.ts';
import './artifacts.css';

export type OpenPullRequestFn = (root: string) => Promise<OpenPullRequestResult>;

export interface PrHandoffArtifactProps {
  payload: PrHandoffPayload;
  /** Injectable open seam; default: bridge port when a root is known. */
  onOpenPullRequest?: OpenPullRequestFn;
  onRefresh?(): void;
}

function errText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message !== '' ? error.message : fallback;
}

export function PrHandoffArtifact(props: PrHandoffArtifactProps) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const context = props.payload?.context ?? null;
  const root = props.payload?.root;

  if (context === null) {
    return (
      <div className="cm-art-pr">
        <p className="cm-art-note" role="status">
          No pinned PR context attached to this card yet — branch, commit SHA, and remote arrive as a typed ref; none are invented here.
        </p>
      </div>
    );
  }

  const disabledReason = prDisabledReasonText(context);
  const openFn = props.onOpenPullRequest
    ?? (root !== undefined ? (r: string) => codeOpenPullRequest({ root: r }) : undefined);
  const openDisabled = !context.canOpen || busy || openFn === undefined || root === undefined;
  const openTitle = disabledReason
    ?? (root === undefined ? 'No project root is attached to this card.'
      : openFn === undefined ? 'Open seam not wired in this host.'
      : 'Open the pull-request page for the pinned branch');

  const open = async () => {
    if (openDisabled || openFn === undefined || root === undefined) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await openFn(root);
      setNotice(`Opened ${result.url} (pinned ${context.branch ?? 'detached'} @ ${shortSha(context.headSha)}).`);
    } catch (cause) {
      setNotice(`Open PR failed: ${errText(cause, 'the host could not open the PR page')}. The pinned context below is unchanged.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cm-art-pr">
      <dl className="cm-art-facts">
        <div><dt>Branch</dt><dd>{context.branch ?? '(detached HEAD — no branch)'}</dd></div>
        <div>
          <dt>Commit</dt>
          <dd title={context.headSha ?? undefined}>
            {context.headSha !== null ? shortSha(context.headSha) : '—'}
            {context.headSha !== null ? <span className="cm-art-sha-full"> ({context.headSha})</span> : null}
          </dd>
        </div>
        <div><dt>Upstream</dt><dd>{context.upstream ?? '—'}</dd></div>
        <div><dt>Remote</dt><dd>{remoteLabel(context.remote, context.remoteName)}</dd></div>
        <div><dt>Base branch</dt><dd>{context.baseBranch ?? '—'}</dd></div>
      </dl>
      <div className="cm-art-actions">
        <button type="button" className="cm-art-btn cm-art-btn--primary"
          disabled={openDisabled} title={openTitle} onClick={() => void open()}>
          {busy ? 'Opening…' : 'Open pull request'}
        </button>
        {props.onRefresh !== undefined ? (
          <button type="button" className="cm-art-btn" onClick={props.onRefresh}>Refresh pinned context</button>
        ) : null}
        {disabledReason !== null ? <span className="cm-art-note" role="status">{disabledReason}</span> : null}
      </div>
      {notice !== null ? <p className="cm-art-note" role="status">{notice}</p> : null}
      <p className="cm-art-note">
        Pinned handoff context from the last refresh — this card never polls PR state.
      </p>
    </div>
  );
}
