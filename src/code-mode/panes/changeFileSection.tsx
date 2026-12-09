import { Check, FileCode2, RotateCcw, X } from 'lucide-react';
import type { ChangeFile, Decision, Decisions } from './paneModel.ts';
import { decisionFor, fileStats, resolvedLines } from './paneModel.ts';

function fileIconClass(path: string): string {
  if (path.endsWith('.py')) return 'rp-file-icon rp-file-icon--py';
  if (path.endsWith('.yaml') || path.endsWith('.yml')) return 'rp-file-icon rp-file-icon--yaml';
  return 'rp-file-icon';
}

export interface ChangeFileSectionProps {
  file: ChangeFile;
  decisions: Decisions;
  onDecision: (hunkId: string, decision: Decision) => void;
}

/**
 * One file's stacked hunks with per-hunk accept/reject toggles
 * (DiffReviewPane). Decisions are local until the pane's action bar
 * applies them: whole-record Accept/Reject all, or "Apply selected
 * hunks" staging only the accepted subset (`code_stage_hunks`).
 */
export function ChangeFileSection({ file, decisions, onDecision }: ChangeFileSectionProps) {
  const stats = fileStats(file.hunks);
  return (
    <section key={file.path} className="rp-change-file" aria-label={file.path}>
      <div className="rp-file-head">
        <FileCode2 size={13} className={fileIconClass(file.path)} aria-hidden />
        <span className="rp-file-path">{file.path}</span>
        <span className="rp-file-stats">
          <span className="rp-stat-add">+{stats.added}</span>{' '}
          {stats.removed > 0 ? <span className="rp-stat-del">-{stats.removed}</span> : null}
        </span>
        {file.isNew ? <span className="rp-new-badge">New</span> : null}
      </div>

      {file.hunks.map((hunk) => {
        const decision = decisionFor(decisions, hunk.id);
        const decided = decision !== 'pending';
        return (
          <section key={hunk.id} className={`rp-hunk${decided ? ' is-decided' : ''}`} aria-label={hunk.header}>
            {hunk.header ? (
              <div className="rp-hunk-head">
                {decided ? (
                  <>
                    <span className={`rp-decided-label is-${decision}`}>
                      {decision === 'accepted' ? <Check aria-hidden style={{ width: 12, height: 12 }} /> : <X aria-hidden style={{ width: 12, height: 12 }} />}
                      {decision === 'accepted' ? 'Accepted' : 'Rejected'}
                    </span>
                    <button
                      type="button" className="rp-icon-btn" aria-label={`Undo decision for hunk ${hunk.header}`}
                      title="Undo decision"
                      onClick={() => onDecision(hunk.id, 'pending')}
                      style={{ marginLeft: 'auto' }}
                    >
                      <RotateCcw aria-hidden />
                    </button>
                  </>
                ) : (
                  <>
                    <span>{hunk.header}</span>
                    <span className="rp-hunk-actions">
                      <button
                        type="button" className="rp-icon-btn" aria-label={`Accept hunk ${hunk.header}`}
                        title="Accept hunk"
                        onClick={() => onDecision(hunk.id, 'accepted')}
                      >
                        <Check aria-hidden />
                      </button>
                      <button
                        type="button" className="rp-icon-btn" aria-label={`Reject hunk ${hunk.header}`}
                        title="Reject hunk"
                        onClick={() => onDecision(hunk.id, 'rejected')}
                      >
                        <X aria-hidden />
                      </button>
                    </span>
                  </>
                )}
              </div>
            ) : null}
            <div className="rp-hunk-body">
              {resolvedLines(hunk, decision).map((line, i) => {
                const no = line.kind === 'del' ? line.oldNo : line.newNo;
                return (
                  <div
                    key={i}
                    data-line-no={no ?? ''}
                    data-file={file.path}
                    className={`rp-line${!decided && line.kind === 'add' ? ' is-add' : ''}${
                      !decided && line.kind === 'del' ? ' is-del' : ''
                    }`}
                  >
                    <span className="rp-gutter">{no ?? ''}</span>
                    <span>{line.text || ' '}</span>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </section>
  );
}
