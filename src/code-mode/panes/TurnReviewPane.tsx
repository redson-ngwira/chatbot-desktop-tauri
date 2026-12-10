import { FileDiff } from 'lucide-react';
import DiffBlock from '../chat/DiffBlock.tsx';
import { toolFilePath, type TurnReview } from '../chat/turnChanges.ts';
import { countDiffStat } from '../chat/diffStat.ts';
import { useTurnUndo } from './useTurnUndo.ts';
import './turnReview.css';

interface TurnReviewPaneProps {
  review: TurnReview;
  sessionId?: string;
  onOpenFile(path: string): void;
  onOpenWorkspaceChanges?: () => void;
}

/** Review recorded edits from one turn in execution order. */
export default function TurnReviewPane({ review, sessionId, onOpenFile, onOpenWorkspaceChanges }: TurnReviewPaneProps) {
  const undo = useTurnUndo(sessionId, review);
  return (
    <section className="rp agent-turn-review" aria-label="Agent turn changes">
      <header className="agent-turn-review-title">
        <FileDiff size={16} aria-hidden />
        <h2>Turn changes</h2>
        {onOpenWorkspaceChanges ? (
          <button type="button" onClick={onOpenWorkspaceChanges}>Workspace changes</button>
        ) : null}
      </header>
      {undo.error ? <p role="alert" className="agent-turn-review-error">{undo.error}</p> : null}
      {review.files.map((file) => {
        const edits = review.edits.filter((edit) => toolFilePath(edit) === file.path);
        return (
          <section key={file.path} className="agent-turn-review-file">
            <h3><button type="button" onClick={() => onOpenFile(file.path)}>{file.path}</button></h3>
            {edits.length === 0 ? <p>No edit preview was recorded.</p> : edits.map((edit, index) => {
              const status = undo.statuses.find((item) => item.messageId === edit.id);
              return (
                <div key={edit.id}>
                  {edits.length > 1 ? <p>Edit {index + 1} of {edits.length} {countDiffStat(edit.diff)}</p> : null}
                  {edit.diff?.length ? <DiffBlock path={file.path} lines={edit.diff} />
                    : <p>No inline preview is available for this edit.</p>}
                  {status?.state === 'available' ? (
                    <button type="button" className="agent-turn-review-undo" disabled={Boolean(undo.pending)}
                      onClick={() => void undo.undo(edit.id)}>
                      {undo.pending === edit.id ? 'Restoring…' : status.createdFile ? 'Remove created file' : 'Undo edit'}
                    </button>
                  ) : null}
                  {status?.state === 'changed' ? <p>File changed since this edit.</p> : null}
                  {status?.state === 'restored' ? <p>{status.createdFile ? 'Created file is absent.' : 'Earlier content is present.'}</p> : null}
                </div>
              );
            })}
          </section>
        );
      })}
    </section>
  );
}
