// Composer presentation parts (split from ComposeBox.tsx for the
// file-size budget): attached-context tray with C-53 provenance
// classes, the replace-or-append busy-confirm row (C-12 — append
// is honestly unavailable until the F21 multi-item queue), and the
// action-row footer (selector slots for shell S-11/S-23, satisfying
// controls, seat buttons, disabled-Send reason in text, hint,
// notice). Behaviour/state stay in ComposeBox + hooks.

import type { ReactNode } from 'react';
import type { PostureView } from './composerPosture.ts';
import type { PrimarySeat } from './composerPosture.ts';

/** Attached-context tray entry (C-53 provenance classes). */
export interface TrayAttachment {
  id: string;
  label: string;
  provenance?: 'typed' | 'pasted-file' | 'referenced-path' | 'page-derived' | 'user-selected';
  detail?: string;
  kind?: string;
  mime?: string;
  uploadId?: string;
}

const PROVENANCE_LABELS: Record<string, string> = {
  typed: 'typed text', 'pasted-file': 'pasted file',
  'referenced-path': 'referenced path',
  'page-derived': 'untrusted page content', 'user-selected': 'user-selected',
};

export function AttachmentTray(props: {
  attachments: readonly TrayAttachment[];
  onRemove(id: string): void;
}) {
  if (props.attachments.length === 0) return null;
  return (
    <div className="cm-conv-tray" aria-label="Attached context">
      {props.attachments.map((a) => (
        <span key={a.id}
          className={`cm-conv-chip cm-conv-chip--${a.provenance ?? 'typed'}`}>
          <span>{a.label}</span>
          <span className="cm-conv-chip-prov">
            {PROVENANCE_LABELS[a.provenance ?? 'typed'] ?? a.provenance ?? 'typed text'}
          </span>
          <button type="button" className="cm-conv-chip-x"
            aria-label={`Remove ${a.label}`}
            onClick={() => props.onRemove(a.id)}>×</button>
        </span>
      ))}
    </div>
  );
}

export function BusyConfirmRow(props: {
  onReplace(): void;
  onDismiss(): void;
}) {
  return (
    <div className="cm-conv-confirm-row" role="group"
      aria-label="A follow-up is already queued">
      <span>A follow-up is already queued. Replace it with this text?</span>
      <button type="button" className="cm-conv-mini" onClick={() => props.onReplace()}>
        Replace queued
      </button>
      <button type="button" className="cm-conv-mini" disabled
        title="Append needs the multi-item queue (F21)">
        Append
      </button>
      <span className="cm-conv-note">
        Append arrives with the multi-item queue (F21) — one follow-up at a time for now.
      </span>
      <button type="button" className="cm-conv-mini" onClick={() => props.onDismiss()}>
        Keep both drafts open
      </button>
    </div>
  );
}

export interface ComposerFooterProps {
  posture: PostureView;
  seat: { primary: PrimarySeat; primaryLabel: string; stopReachable: boolean };
  busy: boolean;
  actionable: boolean;
  primaryDisabled: boolean;
  modelControls?: ReactNode;
  contextUsage?: ReactNode;
  onOpenFolder?(): void;
  onRefreshModels?(): void;
  onStop(): void;
  onPrimary(): void;
  onInterruptSend?(): void;
  hintText: string;
  notice: string;
}

export function ComposerFooter(props: ComposerFooterProps) {
  const { posture, seat } = props;
  const primaryReason = seat.primary === 'send' ? posture.sendDisabledReason : null;
  return (
    <>
      <div className="cm-conv-action-row">
        <span className="cm-conv-slots">
          {props.modelControls}
          {props.contextUsage}
        </span>
        {posture.posture === 'inert' && props.onOpenFolder !== undefined ? (
          <button type="button" className="cm-conv-mini"
            onClick={() => props.onOpenFolder?.()}>
            Open folder
          </button>
        ) : null}
        {posture.posture === 'blocked' && props.onRefreshModels !== undefined ? (
          <button type="button" className="cm-conv-mini"
            onClick={() => props.onRefreshModels?.()}>
            Refresh models
          </button>
        ) : null}
        <span className="cm-conv-seat">
          {seat.stopReachable && props.busy ? (
            <button type="button" className="cm-conv-seat-btn cm-conv-stop"
              onClick={() => props.onStop()}>Stop</button>
          ) : null}
          {props.busy && props.actionable && props.onInterruptSend !== undefined ? (
            <button type="button" className="cm-conv-seat-btn"
              onClick={() => props.onInterruptSend?.()}>
              Stop, then send
            </button>
          ) : null}
          <button type="button" className="cm-conv-seat-btn cm-conv-primary"
            disabled={props.primaryDisabled}
            aria-label={seat.primaryLabel}
            aria-describedby={primaryReason !== null ? 'cm-conv-send-reason' : undefined}
            onClick={() => props.onPrimary()}>
            {seat.primary === 'send' ? (<><span aria-hidden="true">↑</span><span className="cm-conv-sr-only">{seat.primaryLabel}</span></>) : seat.primaryLabel}
          </button>
        </span>
      </div>
      {primaryReason !== null ? (
        <p id="cm-conv-send-reason" className="cm-conv-note" role="status">
          {primaryReason}
        </p>
      ) : posture.reason !== undefined && posture.posture !== 'ready' &&
        posture.posture !== 'busy' && posture.posture !== 'retrying' ? (
        <p className="cm-conv-note" role="status">{posture.reason}</p>
      ) : null}
      <p className="cm-conv-hint">{props.hintText}</p>
      {props.notice !== '' ? (
        <p className="cm-conv-notice" role="status">{props.notice}</p>
      ) : null}
    </>
  );
}
