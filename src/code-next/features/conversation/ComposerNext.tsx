import { useId, useRef, type KeyboardEvent } from 'react';
import ComposerControlsNext from './ComposerControlsNext';
import type { ComposerNextProps } from './composerTypes';
import MentionPickerNext, { mentionOptionId } from './MentionPickerNext';
import { useComposerStateNext } from './useComposerStateNext';
import { useMentionPickerNext } from './useMentionPickerNext';

export { DEFAULT_EXECUTION_OPTIONS, DEFAULT_MODE_OPTIONS } from './ComposerControlsNext';
export type { ComposerExecutionOption, ComposerModeOption } from './ComposerControlsNext';
export type { ComposerNextProps } from './composerTypes';
export { findMentionAtCaret } from './mentionToken';
export type { MentionToken } from './mentionToken';

/**
 * Conversation composer for Code mode — props-driven only.
 *
 * Behaviour (ported by reimplementation from the old Composer, plus the
 * transferable patterns in `docs/second-agent-map/u1-composer-input/map.md`
 * and `u5-conversation-steering/map.md`):
 * - Multiline textarea. Enter sends (idle) or queues (busy); Shift+Enter is
 *   a newline (default browser behaviour, untouched). A composition-closing
 *   Enter (IME) never submits, and held/repeated Enter never machine-guns.
 * - While `busy`, the submit seat swaps by draft content: actionable text
 *   shows a Queue button, an empty draft shows Stop as the primary seat.
 *   Stop stays reachable in both cases (`stopWhileBusy`, default true).
 * - Blocking states (approval pending, a queued follow-up already waiting,
 *   `canSend === false`, whole-composer `disabled`) disable Send/Queue with
 *   a visible, human-readable reason next to the textarea.
 * - Mode and execution-permission selects render from caller-supplied
 *   `modeOptions` / `executionOptions` (pass `[]` to hide either select).
 *   Defaults matching the old AgentModeSelect/ExecutionMode are exported.
 *   The selects live in `ComposerControlsNext`; draft/submit/queue state
 *   in `useComposerStateNext`; @-mention search in `useMentionPickerNext`.
 * - A non-empty `queuedText` renders a labelled queued preview with
 *   Edit/Remove affordances; the caller owns the queue slot and decides
 *   what Edit does with the text (typically: load it back into `value`
 *   and clear the slot).
 * - Typing `@` at a word start opens an inline @-mention file picker
 *   (reimplemented from the old composer's `@` shortcut + FileFinder):
 *   paths are searched via the bridge `findPaths(query)` after a short
 *   debounce, ↑/↓ move, Enter/Tab pick, Esc dismisses the current token.
 *   Picking inserts the `@<path>` token (plus a trailing space when at
 *   the end of the draft) and calls `onAttachFile(path)` when wired —
 *   the intended target is the session's `attachFile`. With no
 *   `onAttachFile` the insert is text-only. IME composition suspends
 *   the picker entirely (no popup, no navigation, no submit).
 *
 * This component owns no session, model, folder, or persistence state.
 * The integrating shell supplies all of that through the props below.
 * In uncontrolled mode (`value` omitted) the textarea keeps its own
 * draft and clears it after a successful onSend/onQueue call; in
 * controlled mode the caller clears/replaces `value` from those
 * callbacks (the snapshot text is passed to them).
 */

const EMPTY_MENTION_EXCLUDED: readonly string[] = [];

export function ComposerNext({
  value,
  defaultValue,
  onChange,
  busy = false,
  queuedText,
  queuedLabel,
  onEditQueued,
  onRemoveQueued,
  approvals,
  approvalPending,
  disabled = false,
  disabledReason,
  canSend = true,
  sendDisabledReason,
  onSend,
  onQueue,
  onStop,
  queueWhileBusy = true,
  stopWhileBusy = true,
  mode,
  defaultMode,
  modeOptions,
  onModeChange,
  modeDisabled,
  modeDisabledReason,
  executionPermissions,
  defaultExecutionPermissions,
  executionOptions,
  onExecutionPermissionsChange,
  executionDisabled,
  executionDisabledReason,
  onAddContext,
  canAddContext = true,
  addContextLabel = 'Add project file',
  onAttachFile,
  findPaths: findPathsProp,
  mentionExcludedPaths = EMPTY_MENTION_EXCLUDED,
  header,
  context,
  actions,
  placeholder,
  ariaLabel = 'Coding task',
  rows = 3,
  autoFocus = false,
  hint,
  id,
  textareaRef,
  className,
}: ComposerNextProps) {
  const internalTextareaRef = useRef<HTMLTextAreaElement>(null);
  const generatedId = useId().replace(/:/g, '');
  const textareaId = id ?? `cn-composer-input-${generatedId}`;
  const reasonId = `${textareaId}-reason`;
  const hintId = `${textareaId}-hint`;
  const mentionListboxId = `${textareaId}-mention-listbox`;

  function setTextareaNode(node: HTMLTextAreaElement | null) {
    internalTextareaRef.current = node;
    if (typeof textareaRef === 'function') textareaRef(node);
    else if (textareaRef && typeof textareaRef === 'object') {
      (textareaRef as { current: HTMLTextAreaElement | null }).current = node;
    }
  }

  function focusTextarea() {
    internalTextareaRef.current?.focus();
  }

  const {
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
  } = useComposerStateNext({
    value,
    defaultValue,
    onChange,
    busy,
    queueWhileBusy,
    disabled,
    disabledReason,
    canSend,
    sendDisabledReason,
    approvals,
    approvalPending,
    queuedText,
    onSend,
    onQueue,
    hint,
    focusTextarea,
  });

  const {
    mentionComposing,
    setMentionComposing,
    mentionPopupOpen,
    visibleMentionPaths,
    effectiveMentionActiveIndex,
    activeMentionPath,
    mentionStatus,
    mentionLimited,
    syncMention,
    selectMention,
    handleMentionKeyDown,
    closeMention,
    clearMentionToken,
    setMentionActiveIndex,
  } = useMentionPickerNext({
    disabled,
    findPaths: findPathsProp,
    mentionExcludedPaths,
    text,
    updateText,
    onAttachFile,
    textareaRef: internalTextareaRef,
  });

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // IME composition owns the keyboard: no popup navigation, no submit.
    if (
      mentionComposing ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    ) {
      return;
    }
    if (handleMentionKeyDown(event)) return;
    if (event.key !== 'Enter' || event.shiftKey) return; // Shift+Enter: newline.
    if (event.repeat) {
      event.preventDefault();
      return;
    }
    if (busy ? canQueueNow : canSubmitNow) {
      event.preventDefault();
      submit(busy ? 'queue' : 'send');
    }
    // Otherwise Enter falls through (e.g. newline in an empty draft),
    // matching the old composer's behaviour.
  }

  function handleEditQueued() {
    if (!hasQueued || queued === null) return;
    loadDraft(queued);
    clearMentionToken();
    onEditQueued?.(queued);
  }

  const describedBy = blockedReason ? reasonId : resolvedHint ? hintId : undefined;

  const rootClasses = [
    'cn-composer-wrap',
    busy ? 'cn-composer-wrap-is-busy' : '',
    disabled ? 'cn-composer-wrap-is-disabled' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={rootClasses}>
      {header !== undefined && header !== null && <div className="cn-composer-header">{header}</div>}
      <div className="cn-composer">
        {context !== undefined && context !== null && (
          <div className="cn-composer-context">{context}</div>
        )}

        {hasQueued && queued !== null && (
          <div className="cn-composer-queued">
            <span className="cn-composer-queued-label">
              {queuedLabel ??
                (busy
                  ? 'Queued — sent before the next model step'
                  : 'Queued — sent when you continue this task')}
            </span>
            <span className="cn-composer-queued-text">{queued}</span>
            {onEditQueued && (
              <button
                type="button"
                className="cn-composer-queued-edit"
                disabled={disabled}
                onClick={handleEditQueued}
              >
                Edit
              </button>
            )}
            {onRemoveQueued && (
              <button
                type="button"
                className="cn-composer-queued-remove"
                disabled={disabled}
                onClick={() => onRemoveQueued(queued)}
              >
                Remove
              </button>
            )}
          </div>
        )}

        <div className="cn-composer-input-wrap">
          <textarea
            id={textareaId}
            ref={setTextareaNode}
            className="cn-composer-input"
            aria-label={ariaLabel}
            aria-describedby={describedBy}
            aria-autocomplete={findPathsProp !== null ? 'list' : undefined}
            aria-expanded={mentionPopupOpen || undefined}
            aria-controls={mentionPopupOpen ? mentionListboxId : undefined}
            aria-activedescendant={
              mentionPopupOpen && activeMentionPath
                ? mentionOptionId(mentionListboxId, effectiveMentionActiveIndex)
                : undefined
            }
            disabled={disabled}
            value={text}
            rows={rows}
            autoFocus={autoFocus}
            placeholder={
              placeholder ??
              (disabled
                ? (disabledReason ?? 'Composer is disabled')
                : busy
                  ? 'Add a follow-up for the next step'
                  : 'Describe the change you want to make')
            }
            onChange={(event) => {
              updateText(event.target.value);
              syncMention(event.target.value, event.target.selectionStart);
            }}
            onSelect={(event) =>
              syncMention(event.currentTarget.value, event.currentTarget.selectionStart)
            }
            onKeyDown={handleTextareaKeyDown}
            onCompositionStart={() => setMentionComposing(true)}
            onCompositionEnd={(event) => {
              setMentionComposing(false);
              syncMention(event.currentTarget.value, event.currentTarget.selectionStart);
            }}
            onBlur={closeMention}
          />
          {mentionPopupOpen && (
            <MentionPickerNext
              id={mentionListboxId}
              paths={visibleMentionPaths}
              activeIndex={effectiveMentionActiveIndex}
              status={mentionStatus}
              limited={mentionLimited}
              onSelect={selectMention}
              onHover={setMentionActiveIndex}
            />
          )}
        </div>

        {blockedReason && (
          <p id={reasonId} className="cn-composer-reason" role="note">
            {blockedReason}
          </p>
        )}
        {!blockedReason && resolvedHint && (
          <p id={hintId} className="cn-composer-hint">
            {resolvedHint}
          </p>
        )}

        <div
          className={`cn-composer-actions${busy ? ' cn-composer-actions-is-busy' : ''}`}
        >
          {onAddContext && (
            <button
              type="button"
              className="cn-composer-add-context"
              aria-label={addContextLabel}
              title={addContextLabel}
              disabled={disabled || !canAddContext}
              onClick={onAddContext}
            >
              <span aria-hidden="true">+</span>
            </button>
          )}

          <ComposerControlsNext
            mode={mode}
            defaultMode={defaultMode}
            modeOptions={modeOptions}
            onModeChange={onModeChange}
            modeDisabled={modeDisabled}
            modeDisabledReason={modeDisabledReason}
            executionPermissions={executionPermissions}
            defaultExecutionPermissions={defaultExecutionPermissions}
            executionOptions={executionOptions}
            onExecutionPermissionsChange={onExecutionPermissionsChange}
            executionDisabled={executionDisabled}
            executionDisabledReason={executionDisabledReason}
            disabled={disabled}
            disabledReason={disabledReason}
            busy={busy}
            approvalBlocked={approvalBlocked}
          />

          {actions}

          <div className="cn-composer-submit">
            {!busy && (
              <button
                type="button"
                className="cn-composer-send"
                aria-label="Send coding task"
                title={blockedReason ?? (hasText ? undefined : 'Write something to send')}
                disabled={!canSubmitNow}
                onClick={() => submit('send')}
              >
                Send
              </button>
            )}

            {busy && queueWhileBusy && hasText && (
              <button
                type="button"
                className="cn-composer-queue"
                aria-label="Queue follow-up"
                title={blockedReason ?? 'Queue follow-up — sent before the next model step'}
                disabled={!canQueueNow}
                onClick={() => submit('queue')}
              >
                Queue
              </button>
            )}

            {busy && stopWhileBusy && (
              <button
                type="button"
                className="cn-composer-stop"
                aria-label="Stop coding task"
                title={disabled ? blockedReason : 'Stop coding task'}
                disabled={disabled}
                onClick={onStop}
              >
                Stop
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default ComposerNext;
