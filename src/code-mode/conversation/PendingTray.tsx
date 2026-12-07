// Queued/steering preview (C-12/C-34/C-44/C-45; PLAN F6-T6
// queued-follow-up card). Honest timing labels derive from session
// deliveryPhase via SubmitPlanner.derivePendingView: while running
// "before the next model step", after Stop "when you continue", a
// closed steer window relabels to "submitted at end of turn".
// Edit-back pops the text to the draft (host clears the slot and
// ComposeBox restores focus/caret). The ordered multi-item list is
// sequenced later (C-13/F21): this tray renders the session's
// single slot exactly — it invents no second queue field.

import { derivePendingView, type PendingBucket } from './SubmitPlanner.ts';

export interface PendingTrayProps {
  queued: { text: string; deliveryPhase?: 'currentTurn' | 'nextTurn' | string } | null;
  busy: boolean;
  gesture?: 'queue' | 'steer';
  steerWindowOpen?: boolean;
  onEditBack(): void;
  onRemove?(): void;
}

export function PendingTray(props: PendingTrayProps) {
  const { queued } = props;
  if (queued === null || queued.text === '') return null;
  const view = derivePendingView({
    text: queued.text, deliveryPhase: queued.deliveryPhase,
    busy: props.busy, gesture: props.gesture,
    steerWindowOpen: props.steerWindowOpen,
  });
  const bucketLabel = (bucket: PendingBucket): string =>
    bucket === 'steering' ? 'Steering' : bucket === 'rejected-to-end-of-turn'
      ? 'End of turn' : 'Queue';
  return (
    <div className="cm-conv-pending" data-pending-bucket={view.bucket}>
      <span className="cm-conv-pending-chip">{bucketLabel(view.bucket)}</span>
      <span className="cm-conv-pending-text">{queued.text}</span>
      <span className="cm-conv-pending-label">{view.label}</span>
      <span className="cm-conv-pending-actions">
        <button type="button" className="cm-conv-mini" onClick={() => props.onEditBack()}>
          Edit back
        </button>
        {props.onRemove !== undefined ? (
          <button type="button" className="cm-conv-mini" onClick={() => props.onRemove?.()}>
            Remove
          </button>
        ) : null}
      </span>
    </div>
  );
}
