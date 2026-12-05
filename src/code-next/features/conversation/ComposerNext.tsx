import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import type { AgentMode, ApprovalRequest, ExecutionPermissions } from '../../bridge/types';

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
 * - A non-empty `queuedText` renders a labelled queued preview with
 *   Edit/Remove affordances; the caller owns the queue slot and decides
 *   what Edit does with the text (typically: load it back into `value`
 *   and clear the slot).
 *
 * This component owns no session, model, folder, or persistence state.
 * The integrating shell supplies all of that through the props below.
 * In uncontrolled mode (`value` omitted) the textarea keeps its own
 * draft and clears it after a successful onSend/onQueue call; in
 * controlled mode the caller clears/replaces `value` from those
 * callbacks (the snapshot text is passed to them).
 */

export interface ComposerModeOption {
  value: AgentMode;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface ComposerExecutionOption {
  value: string;
  label: string;
  permissions: ExecutionPermissions;
  description?: string;
  disabled?: boolean;
}

export const DEFAULT_MODE_OPTIONS: readonly ComposerModeOption[] = [
  { value: 'ask', label: 'Ask' },
  { value: 'plan', label: 'Plan' },
  { value: 'build', label: 'Build' },
];

export const DEFAULT_EXECUTION_OPTIONS: readonly ComposerExecutionOption[] = [
  {
    value: 'ask',
    label: 'Ask first',
    permissions: { stageEdits: false, runChecks: false },
    description: 'Ask before staging edits or running isolated commands.',
  },
  {
    value: 'stage',
    label: 'Auto-stage edits',
    permissions: { stageEdits: true, runChecks: false },
    description: 'Stage edits automatically. Applying them still takes a review.',
  },
  {
    value: 'checks',
    label: 'Auto-run isolated commands',
    permissions: { stageEdits: false, runChecks: true },
    description: 'Run available isolated commands automatically. Ask before staging edits.',
  },
  {
    value: 'yolo',
    label: 'YOLO · isolated commands',
    permissions: { stageEdits: true, runChecks: true },
    description: 'Stage edits and run isolated commands automatically. Applying edits still takes a review.',
  },
];

export interface ComposerNextProps {
  /* Text value: controlled via `value`, or uncontrolled seed via `defaultValue`. */
  value?: string;
  defaultValue?: string;
  /** Fired on every edit (and never synthetically on submit). */
  onChange?: (value: string) => void;

  /** A turn is running: textarea stays editable, Enter queues, Stop is available. */
  busy?: boolean;
  /**
   * The single queued follow-up already waiting, if any. While set, Send
   * and Queue are blocked with a reason, and a labelled preview is shown.
   */
  queuedText?: string | null;
  /** Override for the queued preview label (defaults derive from `busy`). */
  queuedLabel?: string;
  /** Load the queued text back into the draft. Receives the queued text. */
  onEditQueued?: (queuedText: string) => void;
  /** Discard the queued follow-up. Receives the queued text. */
  onRemoveQueued?: (queuedText: string) => void;

  /**
   * Pending approvals blocking submission. Either pass the requests or
   * set `approvalPending`; when both are given `approvalPending` wins.
   */
  approvals?: readonly ApprovalRequest[];
  approvalPending?: boolean;

  /** Whole-composer disable (e.g. no folder open). Blocks typing too. */
  disabled?: boolean;
  /** Reason shown when `disabled` (and used as the textarea description). */
  disabledReason?: string;
  /**
   * Gate for Send/Queue beyond the derived blockers (e.g. no model ready,
   * no folder). Defaults to true; pair with `sendDisabledReason`.
   */
  canSend?: boolean;
  sendDisabledReason?: string;

  /** Submit callbacks; receive a snapshot of the current draft text. */
  onSend?: (text: string) => void;
  onQueue?: (text: string) => void;
  /** Stop the running turn. */
  onStop?: () => void;
  /** Show the Queue seat while busy (default true). */
  queueWhileBusy?: boolean;
  /** Show Stop while busy (default true). */
  stopWhileBusy?: boolean;

  /* Agent mode select. Pass `modeOptions={[]}` to hide. */
  mode?: AgentMode;
  defaultMode?: AgentMode;
  modeOptions?: readonly ComposerModeOption[];
  onModeChange?: (mode: AgentMode) => void;
  /** Defaults to `disabled || busy || approvalPending`. */
  modeDisabled?: boolean;
  modeDisabledReason?: string;

  /* Execution-permission select. Pass `executionOptions={[]}` to hide. */
  executionPermissions?: ExecutionPermissions;
  defaultExecutionPermissions?: ExecutionPermissions;
  executionOptions?: readonly ComposerExecutionOption[];
  onExecutionPermissionsChange?: (
    permissions: ExecutionPermissions,
    option: ComposerExecutionOption,
  ) => void;
  /** Defaults to `disabled || busy`. */
  executionDisabled?: boolean;
  executionDisabledReason?: string;

  /** Optional "add context" button (e.g. attach a project file). */
  onAddContext?: () => void;
  canAddContext?: boolean;
  addContextLabel?: string;

  /** Slots owned by the shell: context/project bar above, attachment chips inside. */
  header?: ReactNode;
  context?: ReactNode;
  /** Extra controls between the selects and the submit cluster (e.g. a model select). */
  actions?: ReactNode;

  placeholder?: string;
  ariaLabel?: string;
  rows?: number;
  autoFocus?: boolean;
  /** Footer hint override: `undefined` derives one, `null` hides it. */
  hint?: string | null;
  id?: string;
  textareaRef?: Ref<HTMLTextAreaElement>;
  className?: string;
}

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
  const [internalText, setInternalText] = useState(defaultValue ?? '');
  const text = value ?? internalText;
  const hasText = text.trim().length > 0;

  const resolvedModeOptions = modeOptions ?? DEFAULT_MODE_OPTIONS;
  const [internalMode, setInternalMode] = useState<AgentMode>(defaultMode ?? 'ask');
  const currentMode = mode ?? internalMode;

  const resolvedExecutionOptions = executionOptions ?? DEFAULT_EXECUTION_OPTIONS;
  const [internalExecution, setInternalExecution] = useState<ExecutionPermissions>(
    () => defaultExecutionPermissions ?? resolvedExecutionOptions[0]?.permissions ?? { stageEdits: false, runChecks: false },
  );
  const currentExecution = executionPermissions ?? internalExecution;
  const currentExecutionOption = resolvedExecutionOptions.find(
    (option) =>
      option.permissions.stageEdits === currentExecution.stageEdits &&
      option.permissions.runChecks === currentExecution.runChecks,
  );

  const approvalBlocked = approvalPending ?? (approvals?.length ?? 0) > 0;
  const queued = queuedText ?? null;
  const hasQueued = queued !== null && queued.trim().length > 0;

  const internalTextareaRef = useRef<HTMLTextAreaElement>(null);
  const generatedId = useId().replace(/:/g, '');
  const textareaId = id ?? `cn-composer-input-${generatedId}`;
  const reasonId = `${textareaId}-reason`;
  const hintId = `${textareaId}-hint`;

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

  function updateText(next: string) {
    if (value === undefined) setInternalText(next);
    onChange?.(next);
  }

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

  function submit(kind: 'send' | 'queue') {
    if (kind === 'send' ? !canSubmitNow : !canQueueNow) return;
    const snapshot = text;
    if (kind === 'send') onSend?.(snapshot);
    else onQueue?.(snapshot);
    // Uncontrolled drafts clear here; controlled callers clear `value`
    // themselves inside onSend/onQueue.
    if (value === undefined) setInternalText('');
    focusTextarea();
  }

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey) return; // Shift+Enter: newline.
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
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
    if (value === undefined) setInternalText(queued);
    onEditQueued?.(queued);
  }

  const resolvedModeDisabled = modeDisabled ?? (disabled || busy || approvalBlocked);
  const currentModeDescription = resolvedModeOptions.find(
    (option) => option.value === currentMode,
  )?.description;
  const resolvedModeTitle =
    modeDisabledReason ??
    (resolvedModeDisabled
      ? approvalBlocked
        ? 'Agent mode is locked while an approval is pending.'
        : busy
          ? 'Agent mode is locked while a task is running.'
          : disabledReason
      : currentModeDescription);

  const resolvedExecutionDisabled = executionDisabled ?? (disabled || busy);
  const resolvedExecutionTitle =
    executionDisabledReason ??
    (resolvedExecutionDisabled
      ? busy
        ? 'Approval mode is locked while a task is running.'
        : disabledReason
      : currentExecutionOption?.description);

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

        <textarea
          id={textareaId}
          ref={setTextareaNode}
          className="cn-composer-input"
          aria-label={ariaLabel}
          aria-describedby={describedBy}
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
          onChange={(event) => updateText(event.target.value)}
          onKeyDown={handleTextareaKeyDown}
        />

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

          {resolvedModeOptions.length > 0 && (
            <label className="cn-composer-select cn-composer-mode-select" title={resolvedModeTitle}>
              <select
                aria-label="Agent mode"
                value={currentMode}
                disabled={resolvedModeDisabled}
                onChange={(event) => {
                  const next = event.target.value as AgentMode;
                  if (mode === undefined) setInternalMode(next);
                  onModeChange?.(next);
                }}
              >
                {!resolvedModeOptions.some((option) => option.value === currentMode) && (
                  <option value={currentMode} disabled>
                    {currentMode}
                  </option>
                )}
                {resolvedModeOptions.map((option) => (
                  <option key={option.value} value={option.value} disabled={option.disabled}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {resolvedExecutionOptions.length > 0 && (
            <label
              className="cn-composer-select cn-composer-execution-select"
              title={resolvedExecutionTitle}
            >
              <select
                aria-label="Task approval mode"
                aria-description={currentExecutionOption?.description}
                value={currentExecutionOption?.value ?? ''}
                disabled={resolvedExecutionDisabled}
                onChange={(event) => {
                  const option = resolvedExecutionOptions.find(
                    (candidate) => candidate.value === event.target.value,
                  );
                  if (!option) return;
                  if (executionPermissions === undefined) setInternalExecution(option.permissions);
                  onExecutionPermissionsChange?.(option.permissions, option);
                }}
              >
                {!currentExecutionOption && (
                  <option value="" disabled>
                    Custom permissions
                  </option>
                )}
                {resolvedExecutionOptions.map((option) => (
                  <option key={option.value} value={option.value} disabled={option.disabled}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          )}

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
