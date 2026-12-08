import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight, Check, ChevronDown, ChevronRight, FileDiff,
  GitBranch, History, Minus, MoreHorizontal, PanelRight, Plus, X,
} from 'lucide-react';
import type { ChangeFile, ChangeScope, Decisions, Hunk, SelectionRef } from './paneModel.ts';
import {
  CHANGE_SCOPES, acceptAll, fileBaseName, pendingHunks, rejectAll,
  selectionRefFromLines, withDecision, withPathDecisions,
} from './paneModel.ts';
import { SelectionPill, useSelectionPill } from './selectionPill.tsx';
import { CHANGES_FILES, DIFF_PATH } from './fixtures.ts';
import { AGENT_PANE_ACCOUNT, useProjectChanges } from './projectScope.ts';
import { acceptAllChanges, rejectAllChanges } from './changeActions.ts';
import { ChangeFileSection } from './changeFileSection.tsx';
import type { RecordView } from '../bridge/shapes/proposal.ts';
import './panes.css';

export interface DiffReviewPaneProps {
  path?: string;
  hunks?: Hunk[];
  files?: ChangeFile[];
  /**
   * Journal account for the live `code_changes` read and the
   * accept/reject-all journal ops. Defaults to AGENT_PANE_ACCOUNT
   * ('agent-pane'); the real app threads the captured accountId
   * (see projectScope.ts).
   */
  account?: string;
  /** Diff selection handed to the main chat composer (Ctrl+L). */
  onAddToChat?: (ref: SelectionRef) => void;
  /** Diff selection handed to a side chat (Ctrl+Shift+S). */
  onAddToSideChat?: (ref: SelectionRef) => void;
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
 * over stacked per-file diff sections with per-hunk accept/reject and a
 * sticky action bar. ⌘/Ctrl+Enter accepts all, ⌘/Ctrl+Shift+Backspace
 * rejects all. Inside Tauri the sections come from `code_changes`
 * under the pane account (see projectScope.ts) and the action bar runs
 * the journal ops (changeActions.ts: accept = apply proposed records,
 * reject = forget proposed / undo applied), then reloads; per-record
 * failures surface in the bar. The scope selector only relabels (the
 * host exposes one net-changes view). Explicit props or non-Tauri keep
 * fixture state, where decisions stay local as before.
 */
export function DiffReviewPane({ path, hunks, files: filesProp, account = AGENT_PANE_ACCOUNT, onAddToChat, onAddToSideChat }: DiffReviewPaneProps) {
  const [reloadNonce, setReloadNonce] = useState(0);
  const changesState = useProjectChanges(account, reloadNonce);
  const files: ChangeFile[] = filesProp
    ?? (hunks ? [{ path: path ?? DIFF_PATH, hunks }]
      : changesState.status === 'ready' ? changesState.files : CHANGES_FILES);
  const isLive = !filesProp && !hunks && changesState.status === 'ready';
  const liveRecords: RecordView[] | null = isLive && changesState.status === 'ready'
    ? changesState.records
    : null;
  const allHunks = files.flatMap((f) => f.hunks);
  const [scopeId, setScopeId] = useState<ChangeScope['id']>('turn');
  const [menuOpen, setMenuOpen] = useState(false);
  const [decisions, setDecisions] = useState<Decisions>({});
  const [busyAction, setBusyAction] = useState<'accept' | 'reject' | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const { pill, clearSelection } = useSelectionPill(rootRef, (start, end) =>
    selectionRefFromLines(fileBaseName(start.file ?? end.file ?? path ?? DIFF_PATH), [start.line, end.line]));

  const scope = CHANGE_SCOPES.find((s) => s.id === scopeId) ?? CHANGE_SCOPES[0];
  const pending = pendingHunks(allHunks, decisions);
  const reviewed = allHunks.length - pending.length;

  async function runLiveAction(kind: 'accept' | 'reject'): Promise<void> {
    if (!liveRecords || busyAction !== null) return;
    setBusyAction(kind);
    setActionMessage(null);
    try {
      const outcome = kind === 'accept'
        ? await acceptAllChanges(liveRecords, account)
        : await rejectAllChanges(liveRecords, account);
      if (outcome.done.length > 0) {
        setDecisions((d) => withPathDecisions(
          d, files, outcome.done.map((r) => r.path), kind === 'accept' ? 'accepted' : 'rejected',
        ));
        setReloadNonce((n) => n + 1);
      }
      const parts: string[] = [];
      if (outcome.failures.length > 0) {
        parts.push(`Failed: ${outcome.failures.map((f) => `${f.path} (${f.error})`).join('; ')}`);
      }
      if (outcome.skipped.length > 0) {
        parts.push(`${outcome.skipped.length} change(s) not ready to ${kind}.`);
      }
      if (parts.length > 0) setActionMessage(parts.join(' '));
    } catch (e) {
      setActionMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyAction(null);
    }
  }

  function handleAcceptAll(): void {
    if (liveRecords) { void runLiveAction('accept'); return; }
    setDecisions((d) => acceptAll(allHunks, d));
  }

  function handleRejectAll(): void {
    if (liveRecords) { void runLiveAction('reject'); return; }
    setDecisions((d) => rejectAll(allHunks, d));
  }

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
      handleAcceptAll();
    } else if (e.key === 'Backspace' && e.shiftKey) {
      e.preventDefault();
      handleRejectAll();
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
        {files.map((file) => (
          <ChangeFileSection
            key={file.path}
            file={file}
            decisions={decisions}
            onDecision={(hunkId, decision) => setDecisions((d) => withDecision(d, hunkId, decision))}
          />
        ))}
      </div>

      <div className="rp-diff-bar">
        <span>
          {files.length} file{files.length === 1 ? '' : 's'} · {pending.length} hunk{pending.length === 1 ? '' : 's'} pending
          {reviewed > 0 ? ` · ${reviewed} reviewed` : ''}
        </span>
        {actionMessage ? (
          <span className="rp-diff-action-msg" role="status">{actionMessage}</span>
        ) : null}
        <span className="rp-diff-bar-spacer" />
        <span className="rp-kbd-hint">⌘↵ accept all</span>
        <button
          type="button" className="rp-btn" disabled={pending.length === 0 || busyAction !== null}
          onClick={handleRejectAll}
        >
          <X aria-hidden /> Reject all
        </button>
        <button
          type="button" className="rp-btn rp-btn-primary" disabled={pending.length === 0 || busyAction !== null}
          onClick={handleAcceptAll}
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
