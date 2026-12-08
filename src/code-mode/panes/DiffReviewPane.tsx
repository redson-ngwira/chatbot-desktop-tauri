import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight, Check, ChevronDown, ChevronRight, FileCode2, FileDiff,
  GitBranch, History, Minus, MoreHorizontal, PanelRight, Plus, RotateCcw, X,
} from 'lucide-react';
import type { ChangeFile, ChangeScope, Decisions, Hunk, SelectionRef } from './paneModel.ts';
import {
  CHANGE_SCOPES, acceptAll, decisionFor, fileBaseName, fileStats, pendingHunks, rejectAll,
  resolvedLines, selectionRefFromLines, withDecision,
} from './paneModel.ts';
import { SelectionPill, useSelectionPill } from './selectionPill.tsx';
import { CHANGES_FILES, DIFF_PATH } from './fixtures.ts';
import { AGENT_PANE_ACCOUNT, useProjectChanges } from './projectScope.ts';
import './panes.css';

export interface DiffReviewPaneProps {
  path?: string;
  hunks?: Hunk[];
  files?: ChangeFile[];
  /**
   * Journal account for the live `code_changes` read. Defaults to
   * AGENT_PANE_ACCOUNT ('agent-pane'); see projectScope.ts for the
   * divergence from run-account ticket staging.
   */
  account?: string;
  /** Diff selection handed to the main chat composer (Ctrl+L). */
  onAddToChat?: (ref: SelectionRef) => void;
  /** Diff selection handed to a side chat (Ctrl+Shift+S). */
  onAddToSideChat?: (ref: SelectionRef) => void;
}

function fileIconClass(path: string): string {
  if (path.endsWith('.py')) return 'rp-file-icon rp-file-icon--py';
  if (path.endsWith('.yaml') || path.endsWith('.yml')) return 'rp-file-icon rp-file-icon--yaml';
  return 'rp-file-icon';
}

const SCOPE_ICON: Record<ChangeScope['id'], typeof History> = {
  turn: History,
  uncommitted: FileDiff,
  staged: Plus,
  unstaged: Minus,
  commits: GitBranch,
};

/**
 * Changes review (Cursor screenshots 00_08_13+): scope selector
 * ("Last Agent Turn +1552" / Uncommitted / Staged / Unstaged / Commits)
 * over stacked per-file diff sections with per-hunk accept/reject and a
 * sticky action bar. ⌘/Ctrl+Enter accepts all, ⌘/Ctrl+Shift+Backspace
 * rejects all (Cursor keyboard-shortcuts docs). Inside Tauri the
 * sections come from `code_changes` under the pane account (see
 * projectScope.ts); explicit props or non-Tauri keep fixture state.
 */
export function DiffReviewPane({ path, hunks, files: filesProp, account = AGENT_PANE_ACCOUNT, onAddToChat, onAddToSideChat }: DiffReviewPaneProps) {
  const changesState = useProjectChanges(account);
  const files: ChangeFile[] = filesProp
    ?? (hunks ? [{ path: path ?? DIFF_PATH, hunks }]
      : changesState.status === 'ready' ? changesState.files : CHANGES_FILES);
  const isLive = !filesProp && !hunks && changesState.status === 'ready';
  const allHunks = files.flatMap((f) => f.hunks);
  const [scopeId, setScopeId] = useState<ChangeScope['id']>('turn');
  const [menuOpen, setMenuOpen] = useState(false);
  const [decisions, setDecisions] = useState<Decisions>({});
  const menuRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const { pill, clearSelection } = useSelectionPill(rootRef, (start, end) =>
    selectionRefFromLines(fileBaseName(start.file ?? end.file ?? path ?? DIFF_PATH), [start.line, end.line]));

  const scope = CHANGE_SCOPES.find((s) => s.id === scopeId) ?? CHANGE_SCOPES[0];
  const pending = pendingHunks(allHunks, decisions);
  const reviewed = allHunks.length - pending.length;

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const onPaneKey = (e: React.KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    const key = e.key.toLowerCase();
    if (pill && key === 'l' && !e.shiftKey) {
      e.preventDefault();
      onAddToChat?.(pill.ref);
      clearSelection();
    } else if (pill && e.shiftKey && key === 's') {
      e.preventDefault();
      onAddToSideChat?.(pill.ref);
      clearSelection();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      setDecisions((d) => acceptAll(allHunks, d));
    } else if (e.key === 'Backspace' && e.shiftKey) {
      e.preventDefault();
      setDecisions((d) => rejectAll(allHunks, d));
    }
  };

  if (!filesProp && !hunks && (changesState.status === 'loading' || changesState.status === 'error')) {
    return (
      <div className="rp" aria-label="Diff review">
        <div className="rp-empty">
          <FileDiff aria-hidden />
          <span>{changesState.status === 'loading' ? 'Loading changes…' : changesState.error}</span>
        </div>
      </div>
    );
  }

  if (files.length === 0) {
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
    <div className="rp" aria-label="Diff review" tabIndex={0} onKeyDown={onPaneKey} ref={rootRef}>
      <div className="rp-changes-head" ref={menuRef}>
        <button
          type="button"
          className="rp-scope-btn"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
        >
          <ArrowLeftRight size={13} aria-hidden />
          <span>{scope.label}</span>
          {scope.stat && !isLive ? <span className="rp-scope-stat">{scope.stat}</span> : null}
          <ChevronDown size={13} aria-hidden />
        </button>
        <span className="rp-crumbs-spacer" />
        <button type="button" className="rp-icon-btn" aria-label="More changes actions"
          title="More changes actions aren't available in this preview" disabled>
          <MoreHorizontal aria-hidden />
        </button>
        <button type="button" className="rp-icon-btn" aria-label="Toggle secondary sidebar"
          title="Secondary sidebar isn't available in this preview" disabled>
          <PanelRight aria-hidden />
        </button>
        {menuOpen && (
          <div className="rp-scope-menu" role="menu" aria-label="Changes scope">
            {CHANGE_SCOPES.map((s) => {
              const Icon = SCOPE_ICON[s.id];
              const selected = s.id === scopeId;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  className="rp-scope-item"
                  onClick={() => { setScopeId(s.id); setMenuOpen(false); }}
                >
                  <Icon size={13} aria-hidden />
                  <span>{s.label}</span>
                  {s.stat && !isLive ? <span className="rp-scope-stat">{s.stat}</span> : null}
                  {selected
                    ? <Check size={13} className="rp-scope-check" aria-hidden />
                    : s.id === 'commits'
                      ? <ChevronRight size={13} className="rp-scope-check" aria-hidden />
                      : null}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="rp-diff-scroll">
        {files.map((file) => {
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
        })}
      </div>

      <div className="rp-diff-bar">
        <span>
          {files.length} file{files.length === 1 ? '' : 's'} · {pending.length} hunk{pending.length === 1 ? '' : 's'} pending
          {reviewed > 0 ? ` · ${reviewed} reviewed` : ''}
        </span>
        <span className="rp-diff-bar-spacer" />
        <span className="rp-kbd-hint">⌘↵ accept all</span>
        <button
          type="button" className="rp-btn" disabled={pending.length === 0}
          onClick={() => setDecisions((d) => rejectAll(allHunks, d))}
        >
          <X aria-hidden /> Reject all
        </button>
        <button
          type="button" className="rp-btn rp-btn-primary" disabled={pending.length === 0}
          onClick={() => setDecisions((d) => acceptAll(allHunks, d))}
        >
          <Check aria-hidden /> Accept all
        </button>
      </div>

      {pill && (onAddToChat || onAddToSideChat) ? (
        <SelectionPill pill={pill} onAddToChat={onAddToChat} onAddToSideChat={onAddToSideChat}
          onPick={() => clearSelection()} />
      ) : null}
    </div>
  );
}
