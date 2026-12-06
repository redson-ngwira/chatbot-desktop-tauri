import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { findPaths as bridgeFindPaths } from '../../bridge/api';
import type {
  AgentMode,
  ApprovalRequest,
  ExecutionPermissions,
  FileMatches,
} from '../../bridge/types';
import MentionPickerNext, { mentionOptionId } from './MentionPickerNext';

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
    label: 'Run checks automatically',
    permissions: { stageEdits: false, runChecks: true },
    description: 'Run available isolated commands automatically. Ask before staging edits.',
  },
  {
    value: 'automatic',
    label: 'Stage and check automatically',
    permissions: { stageEdits: true, runChecks: true },
    description: 'Stage edits and run isolated commands automatically. Applying edits still takes a review.',
  },
];

/** The whitespace-delimited `@token` ending at the caret, if any. */
export interface MentionToken {
  /** Index of the `@` itself. */
  start: number;
  /** Text between `@` and the caret (may be empty right after typing `@`). */
  query: string;
}

/**
 * Find the @-mention token at `caret` in `text`, or `null`.
 *
 * A mention starts at a word start — `@` at index 0 or directly after
 * whitespace (mirroring the old composer's `@` guard) — and runs, without
 * whitespace, up to the caret. So `mail a@b` and `@@x` do not open the
 * picker, while `fix @src/fo` with the caret after `fo` does. A caret in
 * the middle of a token still reports the token up to the caret; picking
 * replaces the whole whitespace-delimited word (see `selectMention`).
 */
export function findMentionAtCaret(
  text: string,
  caret: number | null | undefined,
): MentionToken | null {
  if (caret === null || caret === undefined || caret <= 0) return null;
  const clamped = Math.min(caret, text.length);
  let start = -1;
  for (let index = clamped - 1; index >= 0; index -= 1) {
    const char = text[index] ?? '';
    if (/\s/.test(char)) return null;
    if (char === '@') {
      start = index;
      break;
    }
  }
  if (start < 0) return null;
  if (start > 0 && !/\s/.test(text[start - 1] ?? '')) return null;
  return { start, query: text.slice(start + 1, clamped) };
}

interface MentionSearchState {
  query: string;
  paths: string[];
  limited: boolean;
  error?: string;
}

const EMPTY_MENTION_EXCLUDED: readonly string[] = [];

/** Debounce for @-mention searches; matches the old FileFinder (180 ms). */
const MENTION_SEARCH_DEBOUNCE_MS = 180;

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

  /**
   * Called with the project-relative path picked from the @-mention
   * picker, after the `@<path>` token has been inserted into the draft.
   * Intended wiring is the session's `attachFile(path)` (which dedupes
   * and caps attachments itself). Omit for a text-only insert: the token
   * still lands in the draft, nothing else happens.
   */
  onAttachFile?: (path: string) => void;
  /**
   * Search used by the @-mention picker. Defaults to the bridge
   * `findPaths(query)` (`code_find_paths`). Pass `null` to disable
   * @-mentions entirely — `@` then stays a plain typed character.
   */
  findPaths?: ((query: string) => Promise<FileMatches>) | null;
  /** Paths hidden from the picker (e.g. already-attached `contextPaths`,
   *  mirroring the old FileFinder `excluded` list). Defaults to none. */
  mentionExcludedPaths?: readonly string[];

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
  const mentionListboxId = `${textareaId}-mention-listbox`;

  /* @-mention picker state. The textarea's caret (via onChange/onSelect)
   * is the source of truth for `mention`; `dismissedMentionKey` remembers
   * the exact token Esc dismissed so it stays closed until the token
   * text changes or the caret leaves it. */
  const [mention, setMention] = useState<MentionToken | null>(null);
  const [dismissedMentionKey, setDismissedMentionKey] = useState<string | null>(null);
  const [mentionComposing, setMentionComposing] = useState(false);
  const [mentionSearch, setMentionSearch] = useState<MentionSearchState | null>(null);
  const [mentionActiveIndex, setMentionActiveIndex] = useState(0);

  const mentionsEnabled = findPathsProp !== null;
  const mentionQuery = mention?.query ?? '';
  const mentionKey = mention ? `${mention.start}:${mention.query}` : null;
  const mentionDismissed = mentionKey !== null && dismissedMentionKey === mentionKey;
  const mentionPopupOpen =
    mentionsEnabled && !disabled && !mentionComposing && mention !== null && !mentionDismissed;

  const searchForMentionQuery =
    mention && mentionSearch?.query === mention.query ? mentionSearch : undefined;
  const visibleMentionPaths = [
    ...new Set(
      (searchForMentionQuery?.paths ?? []).filter(
        (path) => !mentionExcludedPaths.includes(path),
      ),
    ),
  ];
  const effectiveMentionActiveIndex = visibleMentionPaths.length
    ? Math.min(mentionActiveIndex, visibleMentionPaths.length - 1)
    : 0;
  const activeMentionPath: string | undefined =
    visibleMentionPaths[effectiveMentionActiveIndex];
  const mentionStatus: string | null = visibleMentionPaths.length
    ? null
    : !mentionQuery
      ? 'Type to search project files'
      : searchForMentionQuery
        ? (searchForMentionQuery.error ?? 'No matching paths.')
        : 'Searching…';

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

  /** Re-derive the mention token from a draft + caret position. */
  function syncMention(nextText: string, caret: number | null) {
    const next =
      mentionsEnabled && !disabled ? findMentionAtCaret(nextText, caret) : null;
    setMention(next);
    if (!next) setDismissedMentionKey(null);
  }

  /* Reset the active row whenever the token under the caret changes;
   * fresh search results reset it again on arrival (below). */
  useEffect(() => {
    setMentionActiveIndex(0);
  }, [mentionKey]);

  /* Debounced @-mention search via the bridge `findPaths` (or the
   * caller's override). Empty queries never fetch — the bridge rejects
   * them and the old FileFinder showed a hint instead. Results are only
   * honoured for the exact query they were fetched for, and a superseded
   * request never lands (cleanup flag, as in FileFinder). Composition
   * suspends searching because `mentionPopupOpen` gates the query. */
  const mentionSearchQuery = mentionPopupOpen && mentionQuery ? mentionQuery : null;
  /* Read the finder through a ref so an inline override prop (new identity
   * per parent render, e.g. while streaming) cannot reset the debounce. */
  const mentionFinderRef = useRef(findPathsProp);
  useEffect(() => {
    mentionFinderRef.current = findPathsProp;
  }, [findPathsProp]);
  useEffect(() => {
    if (!mentionSearchQuery) return;
    const finder = mentionFinderRef.current ?? bridgeFindPaths;
    const query = mentionSearchQuery;
    let current = true;
    const timer = window.setTimeout(() => {
      finder(query).then(
        (result) => {
          if (!current) return;
          setMentionSearch({ query, paths: result.paths, limited: result.limited });
          setMentionActiveIndex(0);
        },
        (error: unknown) => {
          if (!current) return;
          setMentionSearch({
            query,
            paths: [],
            limited: false,
            error: error instanceof Error ? error.message : String(error),
          });
          setMentionActiveIndex(0);
        },
      );
    }, MENTION_SEARCH_DEBOUNCE_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [mentionSearchQuery]);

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

  /**
   * Replace the current @-token (from its `@` through the end of its
   * whitespace-delimited word, so a mid-token caret doesn't strand the
   * remainder) with `@<path>`, adding a trailing space only when the
   * token ran to the end of the draft. Then notify `onAttachFile`.
   */
  function selectMention(path: string) {
    if (!mention) return;
    const tokenCaret = mention.start + 1 + mention.query.length;
    let tokenEnd = tokenCaret;
    while (tokenEnd < text.length && !/\s/.test(text[tokenEnd] ?? '')) tokenEnd += 1;
    const insertion = `@${path}${tokenEnd >= text.length ? ' ' : ''}`;
    const next = text.slice(0, mention.start) + insertion + text.slice(tokenEnd);
    const caretAfter = mention.start + insertion.length;
    updateText(next);
    setMention(null);
    /* Dismiss the just-inserted token by its new key: mid-draft picks end
     * with the caret right after the path (before existing whitespace),
     * which would otherwise re-detect — and reopen for — the same token. */
    setDismissedMentionKey(`${mention.start}:${path}`);
    setMentionSearch(null);
    setMentionActiveIndex(0);
    onAttachFile?.(path);
    // The new caret only exists once the (possibly controlled) value has
    // re-rendered, so restore it on the next frame.
    const restoreCaret = () => {
      const node = internalTextareaRef.current;
      if (!node) return;
      node.focus();
      try {
        node.setSelectionRange(caretAfter, caretAfter);
      } catch {
        // Textarea may be mid-teardown in non-visual environments.
      }
    };
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(restoreCaret);
    } else {
      restoreCaret();
    }
  }

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // IME composition owns the keyboard: no popup navigation, no submit.
    if (
      mentionComposing ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    ) {
      return;
    }
    if (mentionPopupOpen) {
      if (
        (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
        !event.shiftKey &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey
      ) {
        if (visibleMentionPaths.length > 0) {
          event.preventDefault();
          setMentionActiveIndex(
            event.key === 'ArrowDown'
              ? (effectiveMentionActiveIndex + 1) % visibleMentionPaths.length
              : (effectiveMentionActiveIndex - 1 + visibleMentionPaths.length) %
                  visibleMentionPaths.length,
          );
        }
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        if (mentionKey) setDismissedMentionKey(mentionKey);
        return;
      }
      if (event.key === 'Tab' || (event.key === 'Enter' && !event.shiftKey)) {
        if (activeMentionPath) {
          event.preventDefault();
          selectMention(activeMentionPath);
          return;
        }
        if (event.key === 'Enter') {
          // Popup open with nothing to pick (empty query / searching /
          // no matches): swallow Enter so `@query` never sends by
          // accident mid-pick. Esc closes the popup; Enter then sends.
          event.preventDefault();
          return;
        }
        // Tab with no active match falls through: focus moves on and
        // the blur handler closes the popup.
      }
    }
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
    if (value === undefined) setInternalText(queued);
    setMention(null);
    setDismissedMentionKey(null);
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

        <div className="cn-composer-input-wrap">
          <textarea
            id={textareaId}
            ref={setTextareaNode}
            className="cn-composer-input"
            aria-label={ariaLabel}
            aria-describedby={describedBy}
            aria-autocomplete={mentionsEnabled ? 'list' : undefined}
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
            onBlur={() => {
              setMentionComposing(false);
              setMention(null);
              setDismissedMentionKey(null);
            }}
          />
          {mentionPopupOpen && (
            <MentionPickerNext
              id={mentionListboxId}
              paths={visibleMentionPaths}
              activeIndex={effectiveMentionActiveIndex}
              status={mentionStatus}
              limited={searchForMentionQuery?.limited ?? false}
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
