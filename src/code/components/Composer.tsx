import { ArrowUp, Folder, GitBranch, Plus, Square, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import ExecutionMode from './ExecutionMode';
import AgentModeSelect from './AgentModeSelect';
import type { CodingModel } from '../context/modelLimits';
import type { AgentMode } from '../agentMode';
import type { ExecutionPermissions } from '../execution';

interface Props {
  project: string;
  branch: string;
  model: string;
  models: CodingModel[];
  modelReady: boolean;
  inputTokens?: number;
  mode: AgentMode;
  onMode: (mode: AgentMode) => void;
  draft: string;
  busy: boolean;
  approvalPending: boolean;
  hasQueuedFollowUp: boolean;
  onQueue: () => void;
  folderReady: boolean;
  onStop: () => void;
  permissions: ExecutionPermissions;
  canRunChecks: boolean;
  canAttach: boolean;
  onAddContext: () => void;
  context: ReactNode;
  onPermissions: (permissions: ExecutionPermissions) => void;
  onDraft: (value: string) => void;
  onModel: (value: string) => void;
  onSend: () => void;
}

export default function Composer({
  project,
  branch,
  model,
  models,
  modelReady,
  inputTokens,
  mode,
  onMode,
  draft,
  busy,
  approvalPending,
  hasQueuedFollowUp,
  onQueue,
  folderReady,
  onStop,
  permissions,
  canRunChecks,
  canAttach,
  onAddContext,
  context,
  onPermissions,
  onDraft,
  onModel,
  onSend,
}: Props) {
  return (
    <div className="code-composer-wrap">
      <div className="code-context-bar">
        <span>
          <Folder size={14} /> {project || 'No project'}
        </span>
        <span>
          <GitBranch size={14} /> {branch || 'no branch'}
        </span>
      </div>
      <div className="code-composer">
        {context}
        <textarea
          aria-label="Coding task"
          disabled={!folderReady}
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={(event) => {
            if (canAttach && event.key === '@' && !event.nativeEvent.isComposing) {
              const { value, selectionStart } = event.currentTarget;
              if (selectionStart === 0 || /\s/.test(value[selectionStart - 1])) {
                event.preventDefault();
                onAddContext();
                return;
              }
            }
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing &&
              folderReady &&
              modelReady &&
              !approvalPending &&
              !hasQueuedFollowUp &&
              !!draft.trim()
            ) {
              event.preventDefault();
              if (busy) onQueue();
              else onSend();
            }
          }}
          placeholder={
            folderReady
              ? busy ? 'Add a follow-up for the next step' : 'Describe the change you want to make'
              : 'Open a folder to send a coding task'
          }
        />
        <div className="code-composer-actions">
          <button type="button" className="code-add-context" aria-label="Add project file"
            title="Add project file (@)" disabled={!canAttach} onClick={onAddContext}><Plus size={16} aria-hidden /></button>
          <AgentModeSelect mode={mode} onMode={onMode} disabled={busy || approvalPending || !folderReady} />
          {mode === 'build' && <ExecutionMode
            permissions={permissions}
            checksAvailable={canRunChecks}
            disabled={busy || !folderReady}
            onChange={onPermissions}
          />}
          <label className="code-model-select">
            <Zap size={14} />
            <select
              disabled={busy}
              value={model}
              onChange={(event) => onModel(event.target.value)}
              aria-label="Model"
              title={inputTokens ? `Model input budget: ${inputTokens.toLocaleString()} tokens` : 'Model input budget unavailable'}
            >
              {!modelReady && (
                <option value={model} disabled>
                  {model ? `${model} (unavailable)` : 'No tool-capable model'}
                </option>
              )}
              {models.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label || id}
                </option>
              ))}
            </select>
          </label>
          <div className="code-composer-submit">
          {busy && <button type="button" className="code-send" aria-label="Queue follow-up"
            title="Queue follow-up" disabled={!folderReady || hasQueuedFollowUp || !draft.trim()}
            onClick={onQueue}><ArrowUp size={17} aria-hidden /></button>}
          {busy ? (
            <button
              type="button"
              className="code-send"
              onClick={onStop}
              aria-label="Stop coding task"
            >
              <Square size={15} aria-hidden />
            </button>
          ) : (
            <button
              type="button"
              className="code-send"
              disabled={!folderReady || !modelReady || approvalPending || hasQueuedFollowUp || !draft.trim()}
              onClick={onSend}
              aria-label="Send coding task"
            >
              <ArrowUp size={17} aria-hidden />
            </button>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}
