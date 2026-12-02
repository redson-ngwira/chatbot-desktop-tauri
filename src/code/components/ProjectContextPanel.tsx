import { FileText, ListChecks, X } from 'lucide-react';
import type { useProjectInstructions } from '../hooks/useProjectInstructions';

interface Props {
  directory: string;
  instructions: ReturnType<typeof useProjectInstructions>;
  enabled: boolean;
  available: boolean;
  paths: string[];
  busy: boolean;
  onToggle: (enabled: boolean) => void;
  onRemove: (path: string) => void;
  onOpen: (path: string) => void;
}

export default function ProjectContextPanel({
  directory,
  instructions,
  enabled,
  available,
  paths,
  busy,
  onToggle,
  onRemove,
  onOpen,
}: Props) {
  return (
    <div className="code-project-context">
      {paths.length > 0 && (
        <ul className="code-context-files" aria-label="Files included with this task">
          {paths.map((path) => (
            <li key={path}>
              <button type="button" title={path} onClick={() => onOpen(path)}>
                <FileText size={14} aria-hidden />
                {path}
              </button>
              <button
                type="button"
                disabled={busy}
                aria-label={`Remove ${path} from context`}
                onClick={() => onRemove(path)}
              >
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <details>
        <summary>
          <ListChecks size={15} aria-hidden /> Project context
        </summary>
        <div className="code-context-details">
          <p>
            Scope <strong>{directory || 'Project root'}</strong>
          </p>
          {!available && (
            <p role="status">
              Project context requires an updated backend. You can still use folder tools.
            </p>
          )}
          <label>
            <input
              type="checkbox"
              disabled={busy || !available}
              checked={available && enabled}
              onChange={(event) => onToggle(event.target.checked)}
            />{' '}
            Use repository instructions
          </label>
          {available &&
            enabled &&
            (instructions.loading ? (
              <p role="status">Finding instruction files…</p>
            ) : instructions.error ? (
              <p role="status">{instructions.error}</p>
            ) : instructions.sources.length ? (
              <ul>
                {instructions.sources.map((source) => (
                  <li key={source.path}>
                    <button type="button" onClick={() => onOpen(source.path)}>
                      {source.path}
                    </button>
                    {source.truncated && <small>Excerpt</small>}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No repository instructions in this scope.</p>
            ))}
          {instructions.notices.map((notice, index) => (
            <p role="status" key={index}>
              {notice}
            </p>
          ))}
          {available && (
            <p>Instructions and selected text excerpts are sent to the model with your task.</p>
          )}
        </div>
      </details>
    </div>
  );
}
