import { useState } from 'react';
import { FileCode2 } from 'lucide-react';
import DiffView from './DiffView';
import type { ChangeView } from '../../bridge/types';

export interface ProposedChangesNextProps {
  changes: ChangeView[];
  mutatingDisabled: boolean;
  navDisabled: boolean;
  onReview: (id: string, revision: number, approve: boolean) => void;
  onUndo: (id: string) => void;
  onForget: (id: string) => void;
  onOpenFile: (path: string) => void;
}

function ChangeRow({
  change,
  mutatingDisabled,
  navDisabled,
  confirmingForget,
  onReview,
  onUndo,
  onAskForget,
  onKeepForget,
  onForget,
  onOpenFile,
}: {
  change: ChangeView;
  mutatingDisabled: boolean;
  navDisabled: boolean;
  confirmingForget: boolean;
  onReview: (id: string, revision: number, approve: boolean) => void;
  onUndo: (id: string) => void;
  onAskForget: (id: string) => void;
  onKeepForget: () => void;
  onForget: (id: string) => void;
  onOpenFile: (path: string) => void;
}) {
  const showOpen = !change.created || change.applied || change.conflict;
  return (
    <article className="cn-review__change">
      <header className="cn-review__change-head">
        <span className="cn-review__change-path">{change.path}</span>
        {change.created && <small className="cn-review__badge">New file</small>}
        {change.conflict && (
          <small className="cn-review__badge cn-review__badge--conflict">
            Needs inspection
          </small>
        )}
        {change.revision > 0 && !change.applied && (
          <small className="cn-review__badge">Revision {change.revision + 1}</small>
        )}
        {showOpen && (
          <button
            type="button"
            className="cn-review__icon-button"
            disabled={navDisabled}
            onClick={() => onOpenFile(change.path)}
            aria-label={`Open ${change.path}`}
          >
            <FileCode2 size={15} aria-hidden />
          </button>
        )}
      </header>

      <details className="cn-review__change-diff">
        <summary>View change</summary>
        <DiffView
          before={change.before}
          after={change.after}
          created={change.created}
          ariaLabel={`Diff for ${change.path}`}
        />
      </details>

      {change.applied || change.conflict ? (
        <>
          {change.conflict && (
            <p className="cn-review__conflict" role="alert">
              The file no longer matches either saved version. Inspect it before
              making another edit.
            </p>
          )}
          {confirmingForget ? (
            <div
              className="cn-review__confirm"
              role="group"
              aria-label="Retire review record"
            >
              <p>Remove this record from review history? Project files stay as they are.</p>
              <button type="button" disabled={navDisabled} onClick={onKeepForget}>
                Keep record
              </button>
              <button
                type="button"
                disabled={mutatingDisabled}
                onClick={() => onForget(change.id)}
              >
                Remove record
              </button>
            </div>
          ) : (
            <div className="cn-review__actions">
              {change.applied && (
                <button
                  type="button"
                  disabled={mutatingDisabled}
                  onClick={() => onUndo(change.id)}
                >
                  Undo
                </button>
              )}
              <button
                type="button"
                disabled={mutatingDisabled}
                onClick={() => onAskForget(change.id)}
              >
                {change.applied ? 'Forget undo record' : 'Remove review record'}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="cn-review__actions">
          <button
            type="button"
            disabled={mutatingDisabled}
            onClick={() => onReview(change.id, change.revision, true)}
          >
            Apply
          </button>
          <button
            type="button"
            disabled={mutatingDisabled}
            onClick={() => onReview(change.id, change.revision, false)}
          >
            Discard
          </button>
        </div>
      )}
    </article>
  );
}

export default function ProposedChangesNext({
  changes,
  mutatingDisabled,
  navDisabled,
  onReview,
  onUndo,
  onForget,
  onOpenFile,
}: ProposedChangesNextProps) {
  const [forgettingId, setForgettingId] = useState('');

  const pending = changes.filter((change) => !change.applied && !change.conflict);
  const conflicts = changes.filter((change) => change.conflict);
  const applied = changes.filter((change) => change.applied && !change.conflict);

  function renderChange(change: ChangeView) {
    return (
      <ChangeRow
        key={change.id}
        change={change}
        mutatingDisabled={mutatingDisabled}
        navDisabled={navDisabled}
        confirmingForget={forgettingId === change.id}
        onReview={onReview}
        onUndo={onUndo}
        onAskForget={setForgettingId}
        onKeepForget={() => setForgettingId('')}
        onForget={(id) => {
          onForget(id);
          setForgettingId('');
        }}
        onOpenFile={onOpenFile}
      />
    );
  }

  return (
    <section className="cn-review__changes" aria-label="File edits for review">
      <h2 className="cn-review__heading">
        Proposed edits{pending.length > 0 && ` (${pending.length})`}
      </h2>
      {pending.length === 0 ? (
        <p className="cn-review__empty" role="status">
          No proposed edits.
        </p>
      ) : (
        pending.map(renderChange)
      )}
      {conflicts.length > 0 && (
        <details className="cn-review__group" open>
          <summary>Interrupted edits needing inspection ({conflicts.length})</summary>
          {conflicts.map(renderChange)}
        </details>
      )}
      {applied.length > 0 && (
        <details className="cn-review__group">
          <summary>Applied edits ({applied.length})</summary>
          {applied.map(renderChange)}
        </details>
      )}
    </section>
  );
}
