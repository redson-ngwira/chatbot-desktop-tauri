import type { ReactNode, Ref } from 'react';
import type {
  AgentMode,
  ApprovalRequest,
  ExecutionPermissions,
  FileMatches,
} from '../../bridge/types';
import type { ComposerExecutionOption, ComposerModeOption } from './ComposerControlsNext';

/**
 * Public props for `ComposerNext`, kept in their own types module so the
 * component file stays focused on behaviour. `ComposerNext.tsx` re-exports
 * this interface, so existing `ComposerNextProps` imports from there are
 * unchanged.
 */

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
