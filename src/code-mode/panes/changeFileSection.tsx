import { Check, RotateCcw, X } from 'lucide-react';
import type { ChangeFile, Decision, Decisions } from './paneModel.ts';
import { decisionFor, fileStats, resolvedLines } from './paneModel.ts';
import { fileTypeBadge } from './changesStats.ts';
import { highlightHunkLines, tokClassName } from './codeHighlight.ts';

/** Typed badge (changesStats.fileTypeBadge): screenshot family colours. */
export function FileTypeBadge({ path }: { path: string }) {
  const badge = fileTypeBadge(path);
  return (
    <span
      title={badge.title}
      style={{
        color: badge.color, border: `1px solid ${badge.color}55`, background: `${badge.color}1a`,
        fontSize: 9, fontWeight: 700, lineHeight: '16px', minWidth: 20, textAlign: 'center',
        borderRadius: 4, padding: '0 3px', flex: 'none', alignSelf: 'center',
        fontFamily: 'ui-monospace, monospace',
      }}
    >
      {badge.label}
    </span>
  );
}

export interface ChangeFileSectionProps {
  file: ChangeFile;
  decisions: Decisions;
  onDecision: (hunkId: string, decision: Decision) => void;
  /** Batch-select checkbox state (pane scopes Accept/Reject to selected files). */
  selected?: boolean;
  /** Toggle this file in the pane's batch selection. Omit = no checkbox. */
  onToggleSelected?: (path: string) => void;
  /** Per-file reject-all (pane wires journal/fixture reject). Omit = no revert button. */
  onRevertFile?: (path: string) => void;
  revertDisabled?: boolean;
  revertTitle?: string;
  /** Lines become HTML5-draggable while a text selection exists (drag to composer). */
  linesDraggable?: boolean;
}

/**
 * One file's stacked hunks with per-hunk accept/reject toggles
 * (DiffReviewPane). Decisions are local until the pane's action bar
 * applies them: whole-record Accept/Reject all, or "Apply selected
 * hunks" staging only the accepted subset (`code_stage_hunks`).
 * Head row mirrors the screenshot index row: typed badge, path,
 * +N/−M from hunk lines, New, revert arrow, batch checkbox.
 * Hunk lines are syntax-highlighted via W2's codeHighlight module
 * (`highlightHunkLines` + `tokClassName` — the landed API; the brief's
 * `highlightCode` sketch does not exist in that module).
 */
export function ChangeFileSection({
  file, decisions, onDecision, selected = false, onToggleSelected, onRevertFile,
  revertDisabled = false, revertTitle, linesDraggable = false,
}: ChangeFileSectionProps) {
  const stats = fileStats(file.hunks);
  return (
    <section key={file.path} className="rp-change-file" aria-label={file.path}>
      <div className="rp-file-head">
        <FileTypeBadge path={file.path} />
        <span className="rp-file-path">{file.path}</span>
        <span className="rp-file-stats">
          <span className="rp-stat-add">+{stats.added}</span>
          {stats.removed > 0 ? <> <span className="rp-stat-del">−{stats.removed}</span></> : null}
        </span>
        <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 6, alignItems: 'center', flex: 'none' }}>
          {file.isNew ? <span className="rp-new-badge" style={{ marginLeft: 0 }}>New</span> : null}
          {onRevertFile ? (
            <button
              type="button" className="rp-icon-btn" aria-label={`Reject all changes in ${file.path}`}
              title={revertTitle ?? 'Reject all changes in this file'} disabled={revertDisabled}
              onClick={() => onRevertFile(file.path)}
            >
              <RotateCcw aria-hidden />
            </button>
          ) : null}
          {onToggleSelected ? (
            <input
              type="checkbox" checked={selected} aria-label={`Select ${file.path} for batch actions`}
              title="Select file — the pane's Accept/Reject then act on selected files only"
              onChange={() => onToggleSelected(file.path)} style={{ flex: 'none' }}
            />
          ) : null}
        </span>
      </div>

      {file.hunks.map((hunk) => {
        const decision = decisionFor(decisions, hunk.id);
        const decided = decision !== 'pending';
        const lines = resolvedLines(hunk, decision);
        const highlighted = highlightHunkLines(lines, file.path);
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
              {lines.map((line, i) => {
                const no = line.kind === 'del' ? line.oldNo : line.newNo;
                const toks = highlighted[i] ?? [];
                return (
                  <div
                    key={i}
                    draggable={linesDraggable}
                    data-line-no={no ?? ''}
                    data-file={file.path}
                    className={`rp-line${!decided && line.kind === 'add' ? ' is-add' : ''}${
                      !decided && line.kind === 'del' ? ' is-del' : ''
                    }`}
                  >
                    <span className="rp-gutter">{no ?? ''}</span>
                    <span>{toks.length > 0 ? toks.map((tok, ti) => (
                      <span key={ti} className={tokClassName(tok)}>{tok.text}</span>
                    )) : (line.text || ' ')}</span>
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
