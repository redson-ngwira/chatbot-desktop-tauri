import type { Turn } from '../types';

interface Props {
  messages: Turn[];
  models: string[];
  model: string;
  draft: string;
  busy: boolean;
  onModel: (value: string) => void;
  onDraft: (value: string) => void;
  onSend: () => void;
}

export default function TaskPanel({
  messages,
  models,
  model,
  draft,
  busy,
  onModel,
  onDraft,
  onSend,
}: Props) {
  return (
    <aside className="code-task">
      <div className="code-panel-title">Ask about this project</div>
      <div className="code-transcript">
        {messages.map((turn, index) => (
          <article key={`${turn.role}-${index}`} className={`code-turn code-turn-${turn.role}`}>
            <strong>{turn.role}</strong>
            <pre>{turn.content}</pre>
            {turn.calls?.map((call) => (
              <code key={call.id}>
                {call.name}({call.arguments})
              </code>
            ))}
          </article>
        ))}
      </div>
      <div className="code-composer">
        <select value={model} onChange={(event) => onModel(event.target.value)} aria-label="Model">
          {models.length === 0 ? <option value="">No tool-capable model</option> : null}
          {models.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
        <textarea
          aria-label="Coding task"
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          placeholder="Describe the change or question"
        />
        <button className="code-primary" disabled={busy || !model} onClick={onSend}>
          {busy ? 'Working…' : 'Send'}
        </button>
      </div>
    </aside>
  );
}
