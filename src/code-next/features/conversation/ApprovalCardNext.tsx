import { useEffect, useId, useRef, useState } from 'react';
import type { ApprovalChoice, ApprovalRequest } from '../../bridge/types';

/**
 * Approval prompt for one prepared tool call — props-driven only.
 *
 * Reimplemented from the old ApprovalCard with the keyboard-first model
 * the rewrite specifies:
 * - Prompt, detail, and command (or tool name) render from `request`.
 * - Options are buttons. Keys 1–4 choose the matching option, a click
 *   chooses it too, and the first option receives focus on mount (set
 *   `autoFocusFirstOption={false}` when the shell does not want focus
 *   stolen, e.g. a recovered card below the live tail).
 * - Choosing any option except 'no' decides immediately via `onDecide`.
 * - Choosing 'no' does not decide yet: a reason textarea opens (and is
 *   focused) so the user can tell the agent what to change, then
 *   "Confirm rejection" — or Ctrl+Enter inside the textarea — decides
 *   with the reason via `onDecide('no', reason)`. "Cancel" returns to
 *   the options without deciding.
 * - Escape is deliberately not handled here: the shell owns the Esc
 *   precedence stack (approval surface first), and Esc must never be
 *   able to answer an approval from inside this card by accident.
 *
 * Option-to-choice mapping defaults to the old card's parallel order
 * `['yes', 'always', 'no', 'skip']` by index (the strings in
 * `request.options` are display labels, not choices); pass `choices`
 * to override per index. Mount one card per request — keying by
 * `request.call.id` in the shell resets the reason/pending state.
 */

export interface ApprovalCardNextProps {
  request: ApprovalRequest;
  /** Final decision: the chosen option plus a reason (only for 'no'). */
  onDecide: (choice: ApprovalChoice, reason: string) => void;
  /** Parallel to `request.options`; defaults to yes/always/no/skip by index. */
  choices?: readonly ApprovalChoice[];
  disabled?: boolean;
  disabledReason?: string;
  /** Focus the first option button on mount. Default true. */
  autoFocusFirstOption?: boolean;
  defaultReason?: string;
  reasonPlaceholder?: string;
  className?: string;
}

const CHOICE_BY_INDEX: readonly ApprovalChoice[] = ['yes', 'always', 'no', 'skip'];
const CREATE_DIRECTORY_CHOICES: readonly ApprovalChoice[] = ['yes', 'no', 'skip'];
const SHORTCUT_COUNT = 4;

export function ApprovalCardNext({
  request,
  onDecide,
  choices,
  disabled = false,
  disabledReason,
  autoFocusFirstOption = true,
  defaultReason = '',
  reasonPlaceholder = 'Tell the agent what to change',
  className,
}: ApprovalCardNextProps) {
  const [reason, setReason] = useState(defaultReason);
  const [confirmingNo, setConfirmingNo] = useState(false);
  const [trackedCallId, setTrackedCallId] = useState(request.call.id);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  // Reset transient state when a different call is shown in this slot
  // (render-phase adjustment; shells should normally key by call id).
  if (trackedCallId !== request.call.id) {
    setTrackedCallId(request.call.id);
    setReason(defaultReason);
    setConfirmingNo(false);
  }

  // Focus the first option so Enter/Space and 1–4 adjudicate from the
  // keyboard without a tab stop hunt. Re-runs when the call changes.
  useEffect(() => {
    if (!autoFocusFirstOption || disabled) return;
    optionRefs.current[0]?.focus();
  }, [request.call.id, autoFocusFirstOption, disabled]);

  useEffect(() => {
    if (confirmingNo) reasonRef.current?.focus();
  }, [confirmingNo]);

  function choiceForIndex(index: number): ApprovalChoice | undefined {
    const effective = choices ?? (request.call.name === 'create_directory' ? CREATE_DIRECTORY_CHOICES : CHOICE_BY_INDEX);
    return effective[index];
  }

  function decide(index: number) {
    if (disabled) return;
    const choice = choiceForIndex(index);
    if (!choice) return;
    if (choice === 'no') {
      setConfirmingNo(true);
      return;
    }
    setConfirmingNo(false);
    onDecide(choice, '');
  }

  function confirmRejection() {
    if (disabled) return;
    onDecide('no', reason);
  }

  function cancelRejection() {
    setConfirmingNo(false);
    setReason(defaultReason);
    const noIndex = request.options.findIndex((_, index) => choiceForIndex(index) === 'no');
    optionRefs.current[noIndex >= 0 ? noIndex : 0]?.focus();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;

    const target = event.target as HTMLElement | null;
    const inField =
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLInputElement ||
      target instanceof HTMLSelectElement ||
      target?.isContentEditable === true;

    // Inside the reason box, only Ctrl/Cmd+Enter confirms the rejection;
    // digits typed there are reason text, not shortcuts.
    if (inField) {
      if (confirmingNo && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        confirmRejection();
      }
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key.length !== 1 || event.key < '1' || event.key > '4') return;
    const index = Number(event.key) - 1;
    if (index >= request.options.length || index >= SHORTCUT_COUNT) return;
    event.preventDefault();
    decide(index);
  }

  const generatedId = useId().replace(/:/g, '');
  const reasonId = `cn-approval-reason-${generatedId}`;
  const reasonHintId = `${reasonId}-hint`;
  const shortcutCount = Math.min(request.options.length, SHORTCUT_COUNT);

  const rootClasses = [
    'cn-approval-card',
    disabled ? 'cn-approval-card-is-disabled' : '',
    confirmingNo ? 'cn-approval-card-is-rejecting' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={rootClasses}
      role="group"
      aria-label="Approval required"
      aria-disabled={disabled || undefined}
      onKeyDown={handleKeyDown}
    >
      <p className="cn-approval-title">{request.prompt}</p>
      {request.detail && <p className="cn-approval-detail">{request.detail}</p>}
      {request.command ? (
        <pre className="cn-approval-command cn-approval-command-args">{request.command}</pre>
      ) : (
        <code className="cn-approval-command">{request.call.name}</code>
      )}

      <div className="cn-approval-options" role="group" aria-label="Approval options">
        {request.options.map((option, index) => {
          const choice = choiceForIndex(index);
          const isNoPending = confirmingNo && choice === 'no';
          const optionClasses = [
            'cn-approval-option',
            choice ? `cn-approval-option-${choice}` : '',
            isNoPending ? 'cn-approval-option-is-selected' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <button
              key={`${request.call.id}-${index}-${option}`}
              ref={(node) => {
                optionRefs.current[index] = node;
              }}
              type="button"
              className={optionClasses}
              aria-pressed={choice === 'no' ? isNoPending : undefined}
              title={index < SHORTCUT_COUNT ? `Shortcut: ${index + 1}` : (!choice ? 'No choice mapped for this option' : undefined)}
              disabled={disabled || !choice}
              onClick={() => decide(index)}
            >
              {index < SHORTCUT_COUNT && (
                <span className="cn-approval-option-key" aria-hidden="true">
                  {index + 1}
                </span>
              )}
              <span className="cn-approval-option-label">{option}</span>
            </button>
          );
        })}
      </div>

      {shortcutCount > 0 && !confirmingNo && (
        <p className="cn-approval-hint">
          {shortcutCount === 1
            ? 'Press 1 to choose.'
            : `Press 1–${shortcutCount} to choose an option.`}
        </p>
      )}

      {confirmingNo && (
        <div className="cn-approval-reason">
          <label className="cn-approval-reason-label" htmlFor={reasonId}>
            Reason for rejection
          </label>
          <textarea
            id={reasonId}
            ref={reasonRef}
            className="cn-approval-reason-input"
            aria-describedby={reasonHintId}
            disabled={disabled}
            value={reason}
            placeholder={reasonPlaceholder}
            rows={3}
            onChange={(event) => setReason(event.target.value)}
          />
          <p id={reasonHintId} className="cn-approval-reason-hint">
            Ctrl+Enter confirms the rejection · Enter adds a new line, or choose another option above.
          </p>
          <div className="cn-approval-reason-actions">
            <button
              type="button"
              className="cn-approval-confirm-rejection"
              disabled={disabled}
              onClick={confirmRejection}
            >
              Confirm rejection
            </button>
            <button
              type="button"
              className="cn-approval-cancel-rejection"
              disabled={disabled}
              onClick={cancelRejection}
            >
              Back to options
            </button>
          </div>
        </div>
      )}

      {disabled && disabledReason && (
        <p className="cn-approval-disabled-reason" role="note">
          {disabledReason}
        </p>
      )}
    </div>
  );
}

export default ApprovalCardNext;
