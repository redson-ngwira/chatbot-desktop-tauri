import { ArrowUp, Folder, GitBranch, Square, Zap } from 'lucide-react';
import ExecutionMode from './ExecutionMode';
import type { ExecutionPermissions } from '../execution';

interface Props {
  project: string;
  branch: string;
  model: string;
  models: string[];
  modelReady: boolean;
  draft: string;
  busy: boolean;
  approvalPending: boolean;
  folderReady: boolean;
  onStop: () => void;
  permissions: ExecutionPermissions;
  canRunChecks: boolean;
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
  draft,
  busy,
  approvalPending,
  folderReady,
  onStop,
  permissions,
  canRunChecks,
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
        <textarea
          aria-label="Coding task"
          disabled={!folderReady}
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing &&
              folderReady &&
              modelReady &&
              !approvalPending &&
              !busy
            ) {
              event.preventDefault();
              onSend();
            }
          }}
          placeholder={
            folderReady
              ? 'Describe the change you want to make'
              : 'Open a folder to send a coding task'
          }
        />
        <div className="code-composer-actions">
          <ExecutionMode
            permissions={permissions}
            checksAvailable={canRunChecks}
            disabled={busy || !folderReady}
            onChange={onPermissions}
          />
          <label className="code-model-select">
            <Zap size={14} />
            <select
              disabled={busy}
              value={model}
              onChange={(event) => onModel(event.target.value)}
              aria-label="Model"
            >
              {!modelReady && (
                <option value={model} disabled>
                  {model ? `${model} (unavailable)` : 'No tool-capable model'}
                </option>
              )}
              {models.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </label>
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
              disabled={!folderReady || !modelReady || approvalPending || !draft.trim()}
              onClick={onSend}
              aria-label="Send coding task"
            >
              <ArrowUp size={17} aria-hidden />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
