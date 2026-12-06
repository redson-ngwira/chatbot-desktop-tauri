import { useState } from 'react';
import type { ApprovalRequest } from '../../bridge/types';

/**
 * Draft, submit/queue gating, and blocker/hint derivation for
 * `ComposerNext` — extracted from the component without behaviour change.
 * In uncontrolled mode (`value` omitted) the hook keeps the draft and
 * clears it after a successful onSend/onQueue call; in controlled mode
 * the caller clears/replaces `value` from those callbacks (the snapshot
 * text is passed to them).
 */

export interface UseComposerStateNextOptions {
  /* Text value: controlled via `value`, or uncontrolled seed via `defaultValue`. */
  value?: string;
  defaultValue?: string;
  /** Fired on every edit (and never synthetically on submit). */
  onChange?: (value: string) => void;

  /** A turn is running: Enter queues instead of sending. */
  busy?: boolean;
  /** Show the Queue seat while busy (default true). */
  queueWhileBusy?: boolean;

  /** Whole-composer disable (e.g. no folder open). */
  disabled?: boolean;
  /** Reason shown when `disabled` (and used as the textarea description). */
  disabledReason?: string;
  /**
   * Gate for Send/Queue beyond the derived blockers (e.g. no model ready,
   * no folder). Defaults to true; pair with `sendDisabledReason`.
   */
  canSend?: boolean;
  sendDisabledReason?: string;

  /**
   * Pending approvals blocking submission. Either pass the requests or
   * set `approvalPending`; when both are given `approvalPending` wins.
   */
  approvals?: readonly ApprovalRequest[];
  approvalPending?: boolean;

  /** The single queued follow-up already waiting, if any. Blocks Send/Queue. */
  queuedText?: string | null;

  /** Submit callbacks; receive a snapshot of the current draft text. */
  onSend?: (text: string) => void;
  onQueue?: (text: string) => void;

  /** Footer hint override: `undefined` derives one, `null` hides it. */
  hint?: string | null;

  /** Refocus the textarea after submit (the composer owns the ref). */
  focusTextarea?: () => void;
}

export function useComposerStateNext({
  value,
  defaultValue,
  onChange,
  busy = false,
  queueWhileBusy = true,
  disabled = false,
  disabledReason,
  canSend = true,
  sendDisabledReason,
  approvals,
  approvalPending,
  queuedText,
  onSend,
  onQueue,
  hint,
  focusTextarea,
}: UseComposerStateNextOptions) {
  const [internalText, setInternalText] = useState(defaultValue ?? '');
  const text = value ?? internalText;
  const hasText = text.trim().length > 0;

  const approvalBlocked = approvalPending ?? (approvals?.length ?? 0) > 0;
  const queued = queuedText ?? null;
  const hasQueued = queued !== null && queued.trim().length > 0;

  // Persistent blockers, in display precedence. An empty draft is not a
  // "reason" worth printing — it only disables via the trimmed-text check.
  const blockedReason: string | undefined = disabled
    ? (disabledReason ?? 'Composer is disabled.')
    : !canSend
      ? (sendDisabledReason ?? 'Sending is not available right now.')
      : approvalBlocked
        ? 'Resolve the pending approval before sending.'
        : hasQueued
          ? 'A queued follow-up is already waiting. Edit or remove it before adding another.'
          : undefined;

  const canSubmitNow =
    !disabled && canSend && !approvalBlocked && !hasQueued && hasText && Boolean(onSend);
  const canQueueNow =
    busy &&
    queueWhileBusy &&
    !disabled &&
    canSend &&
    !approvalBlocked &&
    !hasQueued &&
    hasText &&
    Boolean(onQueue);

  const resolvedHint =
    hint !== undefined
      ? hint
      : blockedReason
        ? null
        : busy
          ? hasText
            ? 'Enter queues the follow-up · Shift+Enter for a new line'
            : 'Write a follow-up to queue it, or stop the task · Shift+Enter for a new line'
          : 'Enter sends · Shift+Enter for a new line';

  function updateText(next: string) {
    if (value === undefined) setInternalText(next);
    onChange?.(next);
  }

  /**
   * Load text into the uncontrolled draft without firing `onChange`
   * (used by the queued Edit affordance, which fires its own callback).
   */
  function loadDraft(next: string) {
    if (value === undefined) setInternalText(next);
  }

  function submit(kind: 'send' | 'queue') {
    if (kind === 'send' ? !canSubmitNow : !canQueueNow) return;
    const snapshot = text;
    if (kind === 'send') onSend?.(snapshot);
    else onQueue?.(snapshot);
    // Uncontrolled drafts clear here; controlled callers clear `value`
    // themselves inside onSend/onQueue.
    if (value === undefined) setInternalText('');
    focusTextarea?.();
  }

  return {
    text,
    hasText,
    approvalBlocked,
    queued,
    hasQueued,
    blockedReason,
    resolvedHint,
    canSubmitNow,
    canQueueNow,
    updateText,
    loadDraft,
    submit,
  };
}
