// Journalled proposals (R-02..R-06, R-12, R-15, R-17..R-19, R-23a/R-23b):
// proposed/applied/conflict groups over the frozen commands via this
// folder's injectable seam (defaults: bridge ports when account+root
// are given). Every mutation refetches phases (R-16) — no optimistic
// phase is ever invented. Git state stays in its own section (R-06).

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { codeChanges, codeForgetEdit, codeReview, codeUndo } from '../bridge/ports/proposals.ts';
import type { RecordView } from '../bridge/shapes/proposal.ts';
import { HunkDiff, type HunkCommentRequest } from './HunkDiff.tsx';
import {
  actionsForRecord, emptyKindFor, filterRecords, groupRecords,
  hunkCommentMessage, isBundleInexact, isRecordInexact, kindLabelOf,
  type AppliedPatchDelta, type ProposalOutcome,
} from './proposalModel.ts';
import {
  planPreflightAll, runPreflightAllApply,
  type PreflightAllResult, type PreflightProbe,
} from './preflightAllModel.ts';
import './review.css';

export type ProposalActionFn = (record: RecordView) => Promise<unknown>;

export interface ProposalReviewProps {
  account?: string;
  root?: string;
  /** Controlled records (session-owned). Omit to self-fetch via bridge. */
  records?: RecordView[];
  loading?: boolean;
  error?: string | null;
  onRetry?(): void;
  /** Called after every mutation so the owner refetches phases (R-16). */
  onChanged?(): void | Promise<void>;
  /** Injectable seams; default to the bridge ports when account+root set. */
  onApply?: ProposalActionFn;
  onUndo?: ProposalActionFn;
  onForget?: ProposalActionFn;
  /** R-12: queue hunk feedback as a follow-up task message. */
  onQueueHunkComment?(message: string, request: HunkCommentRequest): void;
  /** Supplied exactness per record id (R-15/R-19); absent = exact until an outcome says otherwise. */
  exactById?: Readonly<Record<string, boolean>>;
  /** Host disk/revision probe for preflight-all (R-23b): false = stale. Absent = refetched phase/revision only. */
  preflightProbe?: PreflightProbe;
}

type Notice = { kind: 'status' | 'alert'; text: string };
type ActionKind = 'apply' | 'undo' | 'forget';

function errText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message !== '' ? error.message : fallback;
}
const KIND_BADGE: Record<string, string> = { created: 'Created', deleted: 'Deleted', edited: 'Edited' };

function ActionButton(props: {
  label: string; primary?: boolean; enabled: boolean; seamWired: boolean;
  seamReason: string; gateReason: string; onClick(): void;
}) {
  return (
    <button type="button" className={`cm-review-btn${props.primary === true ? ' cm-review-btn--primary' : ''}`}
      disabled={!props.enabled || !props.seamWired}
      title={!props.seamWired ? props.seamReason : props.gateReason || undefined}
      onClick={props.onClick}>{props.label}</button>
  );
}

export function ProposalReview(props: ProposalReviewProps) {
  const controlled = props.records !== undefined;
  const [internalRecords, setInternalRecords] = useState<RecordView[]>([]);
  const [fetchLoading, setFetchLoading] = useState(!controlled);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  const [filter, setFilter] = useState('');
  const [delta, setDelta] = useState<AppliedPatchDelta | null>(null);
  const [outcomes, setOutcomes] = useState<ProposalOutcome[] | null>(null);
  const [preflight, setPreflight] = useState<PreflightAllResult | null>(null);

  const records = props.records ?? internalRecords;
  const loading = props.loading ?? fetchLoading;
  const error = props.error ?? fetchError;
  const { account, root } = props;
  const wired = account !== undefined && root !== undefined;

  const refetch = useCallback(async () => {
    if (controlled) { await props.onChanged?.(); return; }
    if (!wired) return;
    const payload = await codeChanges({ account: account as string, root: root as string });
    setInternalRecords(payload.records);
  }, [account, controlled, props.onChanged, root, wired]);

  useEffect(() => {
    if (controlled || !wired) { setFetchLoading(false); return; }
    let cancelled = false;
    setFetchLoading(true);
    codeChanges({ account: account as string, root: root as string })
      .then((payload) => { if (!cancelled) { setInternalRecords(payload.records); setFetchError(null); } })
      .catch((cause: unknown) => { if (!cancelled) setFetchError(errText(cause, 'Could not load proposed changes from the journal.')); })
      .finally(() => { if (!cancelled) setFetchLoading(false); });
    return () => { cancelled = true; };
  }, [account, controlled, root, wired]);

  const seam: Record<ActionKind, ProposalActionFn | undefined> = useMemo(() => ({
    apply: props.onApply ?? (wired ? (r) => codeReview({ account: account as string, root: root as string, id: r.id, revision: r.revision }) : undefined),
    undo: props.onUndo ?? (wired ? (r) => codeUndo({ account: account as string, root: root as string, id: r.id, revision: r.revision }) : undefined),
    forget: props.onForget ?? (wired ? (r) => codeForgetEdit({ account: account as string, root: root as string, id: r.id, revision: r.revision }) : undefined),
  }), [account, props.onApply, props.onForget, props.onUndo, root, wired]);

  const refetchOrNotice = async (what: string) => {
    try { await refetch(); } catch (cause) {
      setNotice({ kind: 'alert', text: `Refetch after ${what} failed: ${errText(cause, 'journal unreachable')}.` });
    }
  };

  const runAction = async (record: RecordView, kind: ActionKind) => {
    const fn = seam[kind];
    if (fn === undefined || !actionsForRecord(record)[kind].enabled || busyId !== null || busyAll) return;
    setBusyId(record.id);
    setPreflight(null);
    setNotice(null);
    try {
      await fn(record);
      const verb = kind === 'apply' ? 'Applied' : kind === 'undo' ? 'Undone' : 'Forgotten';
      setNotice({ kind: 'status', text: `${verb}: ${record.path}. Phases refetched from the journal.` });
    } catch (cause) {
      setNotice({ kind: 'alert', text: `${kind} failed for ${record.path}: ${errText(cause, 'the journal refused the action')}. Refetching phases — no optimistic phase is shown.` });
    } finally {
      await refetchOrNotice(record.path);
      setBusyId(null);
    }
  };

  // R-23b preflight-all (F19): preflight every bundle file before
  // touching anything — one stale file refuses the whole Apply-all
  // (zero writes, per-file reasons listed below). All-ready applies
  // serially in sorted order (R-23a semantics preserved: earlier
  // files stay applied on a mid-bundle failure; R-15 exactness).
  const runPreflight = () => {
    if (busyAll || busyId !== null) return;
    const result = planPreflightAll(records, props.preflightProbe);
    setPreflight(result);
    setNotice(result.ready
      ? { kind: 'status', text: `Preflight passed for ${result.outcomes.length} proposal(s) — every file is ready. Apply-all will apply them serially in sorted order.` }
      : { kind: 'alert', text: 'Preflight is not clean — stale file(s) are listed below. Nothing was written.' });
  };

  const applyAll = async () => {
    if (busyAll || busyId !== null || seam.apply === undefined) return;
    setBusyAll(true);
    setNotice(null);
    const run = await runPreflightAllApply({ records, probe: props.preflightProbe, apply: seam.apply });
    setPreflight(run.preflight);
    if (!run.attempted) {
      setOutcomes(null);
      setDelta(null);
      setNotice({ kind: 'alert', text: 'Apply-all refused before touching anything: preflight found stale file(s), listed below. Nothing was written — discard or fix the stale proposal(s), then preflight again.' });
    } else {
      setOutcomes(run.outcomes);
      setDelta(run.delta);
      setNotice(run.delta.exact
        ? { kind: 'status', text: `Applied ${run.outcomes.filter((r) => r.status === 'applied').length} proposal(s) in sorted order. Phases refetched.` }
        : { kind: 'alert', text: 'Apply-all finished with failures — the bundle is labelled inexact below. Earlier applied files stay applied; no rollback is claimed.' });
    }
    await refetchOrNotice('Apply-all');
    setPreflight(null);
    setBusyAll(false);
  };

  const filtered = useMemo(() => filterRecords(records, filter), [records, filter]);
  const groups = useMemo(() => groupRecords(filtered), [filtered]);
  const bundleInexact = isBundleInexact(delta, props.exactById);
  const emptyKind = emptyKindFor(records.length, filtered.length, filter);
  const queueComment = props.onQueueHunkComment !== undefined
    ? (request: HunkCommentRequest) => {
      if (request.path !== null) props.onQueueHunkComment?.(hunkCommentMessage(request.path, request.hunkIndex, request.newLineNo, request.text), request);
    }
    : undefined;

  const renderRow = (record: RecordView) => {
    const actions = actionsForRecord(record);
    const inexact = isRecordInexact(record, props.exactById, outcomes ?? undefined);
    const busy = busyId === record.id || busyAll;
    const seamReason = 'No session/bridge seam is wired for this action in this host.';
    return (
      <article key={record.id} className={`cm-review-row cm-review-row--${record.phase}`} aria-label={`${record.path} (${record.phase})`}>
        <div className="cm-review-row-head">
          <span className="cm-review-path" title={record.path}>{record.path}</span>
          <span className="cm-review-badge">{KIND_BADGE[kindLabelOf(record)]}</span>
          <span className="cm-review-badge cm-review-badge--phase">{record.phase}</span>
          {inexact ? <span className="cm-review-badge cm-review-badge--inexact">Inexact</span> : null}
          <span className="cm-review-rev">rev {record.revision}</span>
          <span className="cm-review-spacer" />
          <ActionButton label="Apply" primary enabled={actions.apply.enabled && !busy} seamWired={seam.apply !== undefined} seamReason={seamReason} gateReason={actions.apply.reason} onClick={() => void runAction(record, 'apply')} />
          <ActionButton label="Undo" enabled={actions.undo.enabled && !busy} seamWired={seam.undo !== undefined} seamReason={seamReason} gateReason={actions.undo.reason} onClick={() => void runAction(record, 'undo')} />
          <ActionButton label={actions.forget.label} enabled={actions.forget.enabled && !busy} seamWired={seam.forget !== undefined} seamReason={seamReason} gateReason={actions.forget.reason} onClick={() => void runAction(record, 'forget')} />
        </div>
        {record.phase === 'conflict' ? (
          <p className="cm-review-conflict-note" role="alert">Conflict — verify this file in the workspace: it changed on disk after staging, so the diff below is the journalled proposal, not current disk content. It is never recomputed. Discard or Forget clears it.</p>
        ) : null}
        {record.phase === 'applied' ? <p className="cm-review-note" role="status">Applied diff: exactly what was written to disk.</p> : null}
        {record.phase === 'proposed' ? <p className="cm-review-note">Proposed diff: Apply writes exactly this; nothing is on disk yet.</p> : null}
        {inexact ? (
          <p className="cm-review-inexact-note" role="alert">Inexact apply — the trustworthy net diff for this file is cleared and not shown. Its per-file outcome is listed under Apply-all results above.</p>
        ) : (
          <HunkDiff path={record.path} before={record.before} after={record.after} onAddHunkComment={queueComment}
            commentDisabledReason={queueComment === undefined ? 'Hunk feedback needs the session composer seam, which this host has not wired.' : undefined} />
        )}
        {record.phase === 'conflict' ? <p className="cm-review-note">Apply unavailable: {actions.apply.reason}</p> : null}
      </article>
    );
  };

  let body: ReactNode;
  if (loading) {
    body = <p className="cm-review-state" role="status">Loading proposed changes from the journal…</p>;
  } else if (error !== null && error !== '') {
    body = (
      <div className="cm-review-state" role="alert"><p>{error}</p>
        {props.onRetry !== undefined ? <button type="button" className="cm-review-btn" onClick={props.onRetry}>Retry</button> : null}
      </div>
    );
  } else if (emptyKind === 'truly-empty') {
    body = (
      <div className="cm-review-state" role="status">
        <p><strong>No proposed edits.</strong> Stage an edit in the files editor to create one — it appears here for review before anything is written to disk.</p>
      </div>
    );
  } else if (emptyKind === 'filtered-empty') {
    body = (
      <div className="cm-review-state" role="status">
        <p>No proposals match “{filter.trim()}”. Proposals exist — this filter hides all of them.</p>
        <button type="button" className="cm-review-btn" onClick={() => setFilter('')}>Clear filter</button>
      </div>
    );
  } else {
    body = (
      <>
        {groups.droppedEmptyPaths.length > 0 ? <p className="cm-review-note" role="status">{groups.droppedEmptyPaths.length} path(s) edited back to an empty net diff are not shown as rows.</p> : null}
        {groups.conflict.length > 0 ? <section aria-label="Conflicts"><h4 className="cm-review-group-head">Conflicts ({groups.conflict.length})</h4>{groups.conflict.map(renderRow)}</section> : null}
        {groups.proposed.length > 0 || groups.inFlight.length > 0 ? <section aria-label="Proposed changes"><h4 className="cm-review-group-head">Proposed ({groups.proposed.length + groups.inFlight.length})</h4>{[...groups.inFlight, ...groups.proposed].map(renderRow)}</section> : null}
        {groups.applied.length > 0 ? <section aria-label="Applied changes"><h4 className="cm-review-group-head">Applied ({groups.applied.length})</h4>{groups.applied.map(renderRow)}</section> : null}
      </>
    );
  }

  return (
    <section className="cm-review-pane" aria-label="Proposed changes (journal)">
      <header className="cm-review-head">
        <div>
          <h3>Proposed changes</h3>
          <p className="cm-review-trust">Journalled proposals: stage → review → Apply writes exactly the diff shown; Undo restores the journalled “before”. Git working-tree state is a separate section below with different trust semantics — the two are never merged.</p>
        </div>
        <span className="cm-review-spacer" />
        <label className="cm-review-sr" htmlFor="cm-proposal-filter">Filter proposals by path</label>
        <input id="cm-proposal-filter" type="search" placeholder="Filter by path…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button type="button" className="cm-review-btn"
          disabled={groups.proposed.length === 0 || busyAll || busyId !== null}
          title={groups.proposed.length === 0 ? 'No proposed changes to preflight.' : 'Preflight every proposed file (snapshot == before, revision current) before touching anything — one stale file refuses the whole bundle'}
          onClick={runPreflight}>Preflight all</button>
        <button type="button" className="cm-review-btn cm-review-btn--primary"
          disabled={groups.proposed.length === 0 || seam.apply === undefined || busyAll || busyId !== null}
          title={seam.apply === undefined ? 'No session/bridge seam is wired for Apply in this host.' : groups.proposed.length === 0 ? 'No proposed changes to apply.' : 'Preflight all files first; if every file is ready, apply serially in sorted order with exact per-file outcomes'}
          onClick={() => void applyAll()}>Apply all</button>
      </header>
      {bundleInexact ? <p className="cm-review-inexact-banner" role="alert">Bundle is inexact — a partial apply happened, so no trustworthy net diff is presented for the affected files. Per-file outcomes are listed; earlier applied files stay applied.</p> : null}
      {outcomes !== null && outcomes.length > 0 ? (
        <ul className="cm-review-outcomes" aria-label="Apply-all per-file outcomes" aria-live="polite">
          {outcomes.map((o) => <li key={o.id}><strong>{o.status}</strong> — {o.path}{o.message !== '' ? <span>: {o.message}</span> : null}</li>)}
        </ul>
      ) : null}
      {preflight !== null && preflight.outcomes.length > 0 ? (
        <ul className="cm-review-outcomes" aria-label="Preflight-all per-file outcomes" aria-live="polite">
          {preflight.outcomes.map((o) => <li key={o.id}><strong>{o.status}</strong> — {o.path} (rev {o.revision}){o.reason !== '' ? <span>: {o.reason}</span> : null}</li>)}
        </ul>
      ) : null}
      {notice !== null ? <p className="cm-review-notice" role={notice.kind}>{notice.text}</p> : null}
      {body}
    </section>
  );
}
