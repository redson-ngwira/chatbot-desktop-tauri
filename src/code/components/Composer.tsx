import {
  ArrowUp,
  Folder,
  GitBranch,
  Mic,
  Plus,
  ShieldCheck,
  Target,
  Terminal,
  Zap,
} from 'lucide-react';

interface Props {
  project: string;
  branch: string;
  model: string;
  models: string[];
  draft: string;
  busy: boolean;
  autoApprove: boolean;
  onDraft: (value: string) => void;
  onModel: (value: string) => void;
  onAutoApprove: (value: boolean) => void;
  onSend: () => void;
}

export default function Composer({
  project,
  branch,
  model,
  models,
  draft,
  busy,
  autoApprove,
  onDraft,
  onModel,
  onAutoApprove,
  onSend,
}: Props) {
  return (
    <div className="code-composer-wrap">
      <div className="code-context-bar">
        <span>
          <Folder size={14} /> {project || 'No project'}
        </span>
        <span>
          <Terminal size={14} /> Local
        </span>
        <span>
          <GitBranch size={14} /> {branch || 'no branch'}
        </span>
      </div>
      <div className="code-composer">
        <textarea
          aria-label="Coding task"
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              onSend();
            }
          }}
          placeholder="Describe the change you want to make"
        />
        <div className="code-composer-actions">
          <button className="code-icon-button" aria-label="Add context">
            <Plus size={16} />
          </button>
          <button
            className={`code-mode-button${autoApprove ? ' is-active' : ''}`}
            onClick={() => onAutoApprove(!autoApprove)}
          >
            <ShieldCheck size={15} /> Approve for me
          </button>
          <span className="code-mode-static">
            <Target size={15} /> Goal
          </span>
          <label className="code-model-select">
            <Zap size={14} />
            <select value={model} onChange={(event) => onModel(event.target.value)} aria-label="Model">
              {models.length === 0 ? <option value="">No tool-capable model</option> : null}
              {models.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </label>
          <button className="code-icon-button" aria-label="Dictate" disabled>
            <Mic size={16} />
          </button>
          <button className="code-send" disabled={busy || !model} onClick={onSend} aria-label="Send">
            <ArrowUp size={17} />
          </button>
        </div>
      </div>
    </div>
  );
}
