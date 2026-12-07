import { useState } from 'react';
import { Check, FileDiff, RotateCcw, X } from 'lucide-react';
import type { Decisions, Hunk } from './paneModel.ts';
import {
  acceptAll, decisionFor, fileStats, pendingHunks, rejectAll,
  resolvedLines, withDecision,
} from './paneModel.ts';
import { DIFF_HUNKS, DIFF_PATH } from './fixtures.ts';
import './panes.css';

export interface DiffReviewPaneProps {
  path?: string;
  hunks?: Hunk[];
}

/**
 * Per-hunk accept/reject with a sticky Keep/Undo-style action bar.
 * ⌘/Ctrl+Enter accepts all, ⌘/Ctrl+Shift+Backspace rejects all
 * (Cursor keyboard-shortcuts docs). Local fixture state only.
 */
export function DiffReviewPane({ path = DIFF_PATH, hunks = DIFF_HUNKS }: DiffReviewPaneProps) {
  const [decisions, setDecisions] = useState<Decisions>({});
  const stats = fileStats(hunks);
  const pending = pendingHunks(hunks, decisions);
  const reviewed = hunks.length - pending.length;

  const onPaneKey = (e: React.KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      setDecisions((d) => acceptAll(hunks, d));
    } else if (e.key === 'Backspace' && e.shiftKey) {
      e.preventDefault();
      setDecisions((d) => rejectAll(hunks, d));
    }
  };

  if (hunks.length === 0) {
    return (
      <div className="rp" aria-label="Diff review">
        <div className="rp-empty">
          <FileDiff aria-hidden />
          <span>No changes to review</span>
        </div>
      </div>
    );
  }

  return (
    <div className="rp" aria-label="Diff review" tabIndex={0} onKeyDown={onPaneKey}>
      <div className="rp-diff-scroll">
        <div className="rp-file-head">
          <span className="rp-file-path">{path}</span>
          <span className="rp-file-stats" aria-label={`${stats.added} additions, ${stats.removed} deletions`}>
            <span className="rp-stat-add">+{stats.added}</span>{' '}
            <span className="rp-stat-del">-{stats.removed}</span>
          </span>
        </div>

        {hunks.map((hunk) => {
          const decision = decisionFor(decisions, hunk.id);
          const decided = decision !== 'pending';
          return (
            <section key={hunk.id} className={`rp-hunk${decided ? ' is-decided' : ''}`} aria-label={hunk.header}>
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
                      onClick={() => setDecisions((d) => withDecision(d, hunk.id, 'pending'))}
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
                        onClick={() => setDecisions((d) => withDecision(d, hunk.id, 'accepted'))}
                      >
                        <Check aria-hidden />
                      </button>
                      <button
                        type="button" className="rp-icon-btn" aria-label={`Reject hunk ${hunk.header}`}
                        title="Reject hunk"
                        onClick={() => setDecisions((d) => withDecision(d, hunk.id, 'rejected'))}
                      >
                        <X aria-hidden />
                      </button>
                    </span>
                  </>
                )}
              </div>
              <div className="rp-hunk-body">
                {resolvedLines(hunk, decision).map((line, i) => {
                  const sign = line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' ';
                  const no = line.kind === 'del' ? line.oldNo : line.newNo;
                  return (
                    <div
                      key={i}
                      className={`rp-line${!decided && line.kind === 'add' ? ' is-add' : ''}${
                        !decided && line.kind === 'del' ? ' is-del' : ''
                      }`}
                    >
                      <span className="rp-gutter">{no ?? ''}</span>
                      <span className="rp-sign">{sign}</span>
                      <span>{line.text || ' '}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <div className="rp-diff-bar">
        <span>
          1 file · {pending.length} hunk{pending.length === 1 ? '' : 's'} pending
          {reviewed > 0 ? ` · ${reviewed} reviewed` : ''}
        </span>
        <span className="rp-diff-bar-spacer" />
        <span className="rp-kbd-hint">⌘↵ accept all</span>
        <button
          type="button" className="rp-btn" disabled={pending.length === 0}
          onClick={() => setDecisions((d) => rejectAll(hunks, d))}
        >
          <X aria-hidden /> Reject all
        </button>
        <button
          type="button" className="rp-btn rp-btn-primary" disabled={pending.length === 0}
          onClick={() => setDecisions((d) => acceptAll(hunks, d))}
        >
          <Check aria-hidden /> Accept all
        </button>
      </div>
    </div>
  );
}
