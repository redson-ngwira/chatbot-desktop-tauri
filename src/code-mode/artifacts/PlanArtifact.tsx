// Plan card (A-04/A-17): the CLIENT-SIDE plan review loop under
// B-PLAN — plan markdown → feedback queued as a follow-up →
// approve-to-build naming the revision. Real backend plan tools
// stay blocked (A-09); no server round-trip is claimed here.
// Keep-planning focuses the composer and leaves the plan
// UNAPPROVED; Edit-plan saves seeded text back unapproved under
// the session cap; Esc returns to the conversation and is NEVER
// a rejection; the guard list (busy / recovered approval / queued
// follow-up) keeps both buttons disabled and must never count as
// approval; re-sent stored text is labelled untrusted.

import { useEffect, useState } from 'react';
import type { PlanPayload } from './ArtifactRegistry.ts';
import {
  PLAN_APPROVAL_GUARD_TEXT, buildApproveToBuildMessage, buildPlanFeedbackMessage,
  planGuard, planRevisionLabel, planTitleFromFirstHeading, validateEditedPlanText,
} from './planModel.ts';
import './artifacts.css';

export interface PlanArtifactProps {
  payload: PlanPayload;
  busy?: boolean;
  recoveredApproval?: boolean;
  queuedFollowUpPresent?: boolean;
  /** Queue plan feedback into the conversation (labelled plan feedback). */
  onQueueFeedback?(message: string, feedback: string, revision: number): void;
  /** Dispatch approve-to-build with the revision named (client-side follow-up). */
  onApprove?(message: string, revision: number): void;
  /** Keep-planning: host focuses the composer; plan stays unapproved. */
  onKeepPlanning?(feedback: string): void;
  /** Focus the composer (host seam; falls back to a composer lookup). */
  onFocusComposer?(): void;
  /** Persist edited plan text UNAPPROVED (host owns the stored revision). */
  onSavePlanText?(text: string, revision: number): void;
  /** Esc target: return to the conversation — dismissal, never rejection. */
  onReturnToConversation?(): void;
}

function focusComposerFallback(onFocusComposer?: () => void): void {
  if (onFocusComposer !== undefined) { onFocusComposer(); return; }
  if (typeof document !== 'undefined') {
    const el = document.querySelector<HTMLElement>('[data-cm-composer-input]');
    el?.focus();
  }
}

export function PlanArtifact(props: PlanArtifactProps) {
  const revision = props.payload.revision;
  const [savedText, setSavedText] = useState(props.payload.text);
  const [feedback, setFeedback] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(props.payload.text);
  const [editError, setEditError] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [approvedLocal, setApprovedLocal] = useState(props.payload.state === 'approved');

  useEffect(() => {
    setSavedText(props.payload.text);
    if (props.payload.state === 'approved') setApprovedLocal(true);
  }, [props.payload.text, props.payload.state]);

  const title = planTitleFromFirstHeading(savedText);
  const guard = planGuard({
    busy: props.busy, recoveredApproval: props.recoveredApproval,
    queuedFollowUpPresent: props.queuedFollowUpPresent,
  });
  const approved = approvedLocal || props.payload.state === 'approved';
  const awaiting = props.payload.state === 'awaiting-review';
  const approveDisabled = approved || !guard.canApprove || props.onApprove === undefined;
  const keepDisabled = approved || !guard.canKeepPlanning;
  const guardTitle = guard.reasons.length > 0 ? guard.reasons.join(' ') : undefined;

  const queueFeedback = () => {
    const text = feedback.trim();
    if (text === '' || props.onQueueFeedback === undefined) return;
    props.onQueueFeedback(buildPlanFeedbackMessage(text, revision), text, revision);
    setFeedback('');
    setNotice('Queued as a plan-feedback follow-up — this is not an approval.');
  };

  const keepPlanning = () => {
    if (keepDisabled) return;
    if (props.onKeepPlanning !== undefined) props.onKeepPlanning(feedback);
    else focusComposerFallback(props.onFocusComposer);
    setNotice('Keep planning — the plan stays unapproved; typed feedback becomes the next plan-mode turn and supersedes the stored plan.');
  };

  const approve = () => {
    if (approveDisabled || props.onApprove === undefined) return;
    props.onApprove(buildApproveToBuildMessage({ text: savedText, revision }), revision);
    setApprovedLocal(true);
    setNotice(`Approved — build prompt for ${planRevisionLabel(revision)} sent with the stored text labelled untrusted. No server plan round-trip is involved (B-PLAN).`);
  };

  const startEdit = () => { setDraft(savedText); setEditError(''); setEditing(true); };
  const saveEdit = () => {
    const validated = validateEditedPlanText(draft);
    if (!validated.ok) { setEditError(validated.reason); return; }
    setSavedText(validated.text);
    setApprovedLocal(false);
    setEditing(false);
    setEditError('');
    props.onSavePlanText?.(validated.text, revision);
    setNotice('Plan saved unapproved — approval now refers to the text shown.');
  };

  // Esc = return to conversation, NEVER reject (A-04): dismissal
  // leaves the plan unapproved in plan mode.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    props.onReturnToConversation?.();
    setNotice('Returned to conversation — Esc is dismissal, not rejection; the plan stays unapproved in plan mode.');
  };

  return (
    <div className={`cm-art-plan${awaiting ? ' cm-art-plan--awaiting' : ''}${approved ? ' cm-art-plan--approved' : ''}`}
      onKeyDown={onKeyDown} aria-label={`Plan: ${title}`}>
      <p className="cm-art-plan-head">
        <strong>{title}</strong>
        <span className="cm-art-badge">{planRevisionLabel(revision)}</span>
        {awaiting ? <span className="cm-art-badge cm-art-badge--awaiting">Awaiting review — plan mode</span> : null}
        {approved ? <span className="cm-art-badge">Approved revision {revision}</span> : null}
      </p>
      {awaiting ? (
        <p className="cm-art-note" role="status">
          Awaiting your review — plan mode blocks the turn without hiding the timeline. Press Esc to return to the conversation (never a rejection).
        </p>
      ) : null}

      {editing ? (
        <div className="cm-art-plan-edit">
          <label htmlFor="cm-art-plan-draft">Edit plan text (saves unapproved)</label>
          <textarea id="cm-art-plan-draft" rows={10} value={draft}
            onChange={(e) => setDraft(e.target.value)} />
          {editError !== '' ? <p className="cm-art-alert" role="alert">{editError}</p> : null}
          <div className="cm-art-actions">
            <button type="button" className="cm-art-btn cm-art-btn--primary" onClick={saveEdit}>Save plan (unapproved)</button>
            <button type="button" className="cm-art-btn" onClick={() => { setEditing(false); setEditError(''); }}>Cancel edit</button>
          </div>
        </div>
      ) : (
        <>
          <pre className="cm-art-plan-text">{savedText}</pre>
          <p className="cm-art-note">
            Stored plan text is untrusted data when re-sent as the build prompt (JSON-quoted, not instructions).
          </p>
          <div className="cm-art-actions">
            <button type="button" className="cm-art-btn" disabled={approved} onClick={startEdit}>Edit plan</button>
          </div>
        </>
      )}

      <div className="cm-art-plan-feedback">
        <label htmlFor="cm-art-plan-feedback">Feedback on this plan</label>
        <textarea id="cm-art-plan-feedback" rows={3} value={feedback}
          placeholder="What should change in the plan?…" disabled={approved}
          onChange={(e) => setFeedback(e.target.value)} />
        <div className="cm-art-actions">
          <button type="button" className="cm-art-btn" disabled={approved || feedback.trim() === '' || props.onQueueFeedback === undefined}
            title={props.onQueueFeedback === undefined ? 'Session seam not wired for queued follow-ups in this host.' : undefined}
            onClick={queueFeedback}>
            Queue feedback
          </button>
          <button type="button" className="cm-art-btn" disabled={keepDisabled} title={guardTitle} onClick={keepPlanning}>
            Keep planning
          </button>
          <button type="button" className="cm-art-btn cm-art-btn--primary"
            disabled={approveDisabled}
            title={guardTitle ?? (props.onApprove === undefined ? 'Session seam not wired for approve-to-build in this host.' : `Approve and build ${planRevisionLabel(revision)}`)}
            onClick={approve}>
            Approve and build (revision {revision})
          </button>
        </div>
        <p className="cm-art-guard" role="note">{PLAN_APPROVAL_GUARD_TEXT}</p>
        {guard.reasons.length > 0 ? (
          <ul className="cm-art-guard-list" aria-label="Approval guards">
            {guard.reasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
        ) : null}
      </div>
      {notice !== null ? <p className="cm-art-notice" role="status">{notice}</p> : null}
    </div>
  );
}
