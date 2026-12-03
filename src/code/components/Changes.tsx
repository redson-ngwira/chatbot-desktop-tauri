import { useState } from 'react';
import { FileCode2 } from 'lucide-react';
import type { ChangeView } from '../types';

interface Props {
  changes: ChangeView[];
  disabled: boolean;
  onReview: (id: string, revision: number, approve: boolean) => void;
  onUndo: (id: string) => void;
  onForget: (id: string) => void;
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

export default function Changes({
  changes,
  disabled,
  onReview,
  onUndo,
  onForget,
  onOpenFile,
}: Props) {
  const [forgetting, setForgetting] = useState('');
  const pending = changes.filter((change) => !change.applied && !change.conflict);
  const conflicts = changes.filter((change) => change.conflict);
  const applied = changes.filter((change) => change.applied);

  function row(change: ChangeView) {
    return (
      <article key={change.id} className="code-change">
        <header>
          <span>{change.path}</span>
          {change.created ? <small>New file</small> : null}
          {change.conflict && <small>Needs inspection</small>}
          {change.revision > 0 && !change.applied && <small>Revision {change.revision + 1}</small>}
          {(!change.created || change.applied || change.conflict) && (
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
        {change.applied || change.conflict ? (
          <>
            {change.conflict && (
              <p className="code-change-conflict">
                The file no longer matches either saved version. Inspect it before making another
                edit.
              </p>
            )}
            {forgetting === change.id ? (
              <div className="code-change-confirm" role="group" aria-label="Retire review record">
                <p>Remove this record from review history? Project files stay as they are.</p>
                <button type="button" onClick={() => setForgetting('')}>
                  Keep record
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    onForget(change.id);
                    setForgetting('');
                  }}
                >
                  Remove record
                </button>
              </div>
            ) : (
              <div className="code-change-actions">
                {change.applied && (
                  <button type="button" disabled={disabled} onClick={() => onUndo(change.id)}>
                    Undo
                  </button>
                )}
                <button type="button" disabled={disabled} onClick={() => setForgetting(change.id)}>
                  {change.applied ? 'Forget undo record' : 'Remove review record'}
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="code-change-actions">
            <button type="button" disabled={disabled} onClick={() => onReview(change.id, change.revision, true)}>
              Apply
            </button>
            <button type="button" disabled={disabled} onClick={() => onReview(change.id, change.revision, false)}>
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
      {conflicts.length > 0 && (
        <details className="code-applied-changes" open>
          <summary>Interrupted edits needing inspection ({conflicts.length})</summary>
          {conflicts.map(row)}
        </details>
      )}
      {applied.length > 0 && (
        <details className="code-applied-changes">
          <summary>Applied edits ({applied.length})</summary>
          {applied.map(row)}
        </details>
      )}
    </section>
  );
}
