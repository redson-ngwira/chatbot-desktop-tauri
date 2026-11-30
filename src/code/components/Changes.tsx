import type { ChangeView } from '../types';

interface Props {
  changes: ChangeView[];
  onReview: (id: string, approve: boolean) => void;
  onUndo: (id: string) => void;
}

export default function Changes({ changes, onReview, onUndo }: Props) {
  return (
    <div className="code-changes">
      <div className="code-panel-title">Review edits</div>
      {changes.length === 0 ? <p className="code-empty">No staged edits.</p> : null}
      {changes.map((change) => (
        <article key={change.id} className="code-change">
          <header>
            {change.path}
            {change.created ? ' (new)' : ''}
            {change.applied ? ' · applied' : ''}
          </header>
          <details>
            <summary>View change</summary>
            <pre>- {change.before}</pre>
            <pre>+ {change.after}</pre>
          </details>
          {change.applied ? (
            <button onClick={() => onUndo(change.id)}>Undo</button>
          ) : (
            <div className="code-change-actions">
              <button onClick={() => onReview(change.id, true)}>Apply</button>
              <button onClick={() => onReview(change.id, false)}>Discard</button>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
