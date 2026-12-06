import { useState } from 'react';
import type { AgentMode, ExecutionPermissions } from '../../bridge/types';

/**
 * Mode and execution-permission selects for `ComposerNext`, rendering from
 * caller-supplied options (pass `[]` to hide either select). Owns the
 * uncontrolled mode/execution state (mounted unconditionally by the
 * composer, so state survives a select being hidden and reappearing) and
 * the locked/disabled titles; the composer passes the controlled values
 * and callbacks straight through its props.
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

export interface ComposerControlsNextProps {
  /* Agent mode select. Pass `modeOptions={[]}` to hide. */
  mode?: AgentMode;
  defaultMode?: AgentMode;
  modeOptions?: readonly ComposerModeOption[];
  onModeChange?: (mode: AgentMode) => void;
  /** Defaults to `disabled || busy || approvalBlocked`. */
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

  /** Whole-composer disable, used by the select defaults and titles. */
  disabled?: boolean;
  disabledReason?: string;
  busy?: boolean;
  approvalBlocked?: boolean;
}

export function ComposerControlsNext({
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
  disabled = false,
  disabledReason,
  busy = false,
  approvalBlocked = false,
}: ComposerControlsNextProps) {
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

  return (
    <>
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
    </>
  );
}

export default ComposerControlsNext;
