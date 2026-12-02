import { FileCode2 } from 'lucide-react';
import type { ChangeView } from '../types';

interface Props {
  changes: ChangeView[];
  disabled: boolean;
  onReview: (id: string, approve: boolean) => void;
  onUndo: (id: string) => void;
  onOpenFile: (path: string) => void;
}

function ChangeExcerpt({ before, after }: { before: string; after: string }) {
  const oldLines = before.split('\n');
  const newLines = after.split('\n');
  let start = 0;
  while (start < oldLines.length && start < newLines.length && oldLines[start] === newLines[start])
    start++;
  let end = 0;
  while (
    end < oldLines.length - start &&
    end < newLines.length - start &&
    oldLines[oldLines.length - end - 1] === newLines[newLines.length - end - 1]
  )
    end++;
  const oldExcerpt = oldLines.slice(start, oldLines.length - end);
  const newExcerpt = newLines.slice(start, newLines.length - end);
  return (
    <div className="code-change-excerpt">
      <p>Changes near line {start + 1}</p>
      {oldExcerpt.length > 0 && (
        <pre aria-label="Removed text" className="removed">
          {oldExcerpt.join('\n')}
        </pre>
      )}
      {newExcerpt.length > 0 && (
        <pre aria-label="Added text" className="added">
          {newExcerpt.join('\n')}
        </pre>
      )}
    </div>
  );
}

export default function Changes({ changes, disabled, onReview, onUndo, onOpenFile }: Props) {
  const pending = changes.filter((change) => !change.applied);
  const applied = changes.filter((change) => change.applied);

  function row(change: ChangeView) {
    return (
      <article key={change.id} className="code-change">
        <header>
          <span>{change.path}</span>
          {change.created ? <small>New file</small> : null}
          {(!change.created || change.applied) && (
            <button
              type="button"
              onClick={() => onOpenFile(change.path)}
              aria-label={`Open ${change.path}`}
            >
              <FileCode2 size={15} aria-hidden />
            </button>
          )}
        </header>
        <details>
          <summary>View change</summary>
          <ChangeExcerpt before={change.before} after={change.after} />
        </details>
        {change.applied ? (
          <button type="button" disabled={disabled} onClick={() => onUndo(change.id)}>
            Undo
          </button>
        ) : (
          <div className="code-change-actions">
            <button type="button" disabled={disabled} onClick={() => onReview(change.id, true)}>
              Apply
            </button>
            <button type="button" disabled={disabled} onClick={() => onReview(change.id, false)}>
              Discard
            </button>
          </div>
        )}
      </article>
    );
  }

  return (
    <section className="code-changes" aria-label="File edits for review">
      <h2 className="code-panel-title">
        Proposed edits{pending.length > 0 && ` (${pending.length})`}
      </h2>
      {pending.length === 0 ? <p className="code-empty">No proposed edits.</p> : pending.map(row)}
      {applied.length > 0 && (
        <details className="code-applied-changes">
          <summary>Applied edits ({applied.length})</summary>
          {applied.map(row)}
        </details>
      )}
    </section>
  );
}
