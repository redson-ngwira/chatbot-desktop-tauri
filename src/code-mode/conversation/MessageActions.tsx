// Per-message actions (C-27/C-28): assistant copies raw markdown,
// user copies plain text, failures are announced inline. Edit-and-
// resend is offered only for turn-initial user prompts while idle
// (steered/mid-turn prompts are disabled WITH the reason, never
// tooltip-only) and confirms before any truncation. Fork renders
// only when the backend seam supplies a handler — never faked
// (F6-T6). No per-message footer chrome (G-31 rejected form).

import { useEffect, useRef, useState } from 'react';

export interface MessageActionsProps {
  text: string;
  role: 'user' | 'assistant';
  /** Turn-initial prompts may be edited; steered/mid-turn may not. */
  turnInitial?: boolean;
  steeredOrMidTurn?: boolean;
  idle?: boolean;
  onEditResend?(text: string): void;
  onFork?(): void;
}

export function MessageActions(props: MessageActionsProps) {
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => {
    if (timer.current !== undefined) window.clearTimeout(timer.current);
  }, []);
  const announce = (message: string): void => {
    setNote(message);
    if (timer.current !== undefined) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNote(''), 3000);
  };
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(props.text);
      announce('Copied.');
    } catch {
      announce('Copy failed — select the text to copy.');
    }
  };
  const canEdit = props.turnInitial === true && props.steeredOrMidTurn !== true &&
    props.idle !== false;
  const editReason = props.steeredOrMidTurn === true
    ? 'Steered or mid-turn prompts cannot be edited.'
    : props.idle === false ? 'Wait until the run finishes to edit and resend.'
    : 'Only the prompt that started a turn can be edited.';
  return (
    <span className="cm-conv-actions">
      <button type="button" className="cm-conv-mini" onClick={() => void copy()}>
        Copy {props.role === 'assistant' ? 'raw' : 'plain'}
      </button>
      {props.onFork !== undefined ? (
        <button type="button" className="cm-conv-mini" onClick={() => props.onFork?.()}>
          Fork
        </button>
      ) : null}
      {props.onEditResend !== undefined && props.role === 'user' ? (
        confirming ? (
          <span className="cm-conv-confirm">
            <span>Rewinds this conversation to this prompt (files untouched). Confirm?</span>
            <button type="button" className="cm-conv-mini"
              onClick={() => { setConfirming(false); props.onEditResend?.(props.text); }}>
              Edit and resend
            </button>
            <button type="button" className="cm-conv-mini"
              onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </span>
        ) : canEdit ? (
          <button type="button" className="cm-conv-mini"
            onClick={() => setConfirming(true)}>
            Edit and resend
          </button>
        ) : (
          <span className="cm-conv-action-disabled">
            <button type="button" className="cm-conv-mini" disabled
              aria-describedby={undefined}>
              Edit and resend
            </button>
            <span className="cm-conv-note">{editReason}</span>
          </span>
        )
      ) : null}
      {note !== '' ? <span role="status" className="cm-conv-note">{note}</span> : null}
    </span>
  );
}
