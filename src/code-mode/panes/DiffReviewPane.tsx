import { useRef, useState } from 'react';
import { ArrowLeftRight, Check, FileDiff, X } from 'lucide-react';
import type { ChangeFile, Decisions, Hunk, SelectionRef } from './paneModel.ts';
import { acceptAll, rejectAll, selectionRefFromLines, withDecision, withPathDecisions } from './paneModel.ts';
import { SelectionPill, setSelectionRefDrag, useSelectionPill } from './selectionPill.tsx';
import { CHANGES_FILES, DIFF_PATH } from './fixtures.ts';
import { AGENT_PANE_ACCOUNT, resolveProjectRoot, useProjectChanges, useProjectGitStatus } from './projectScope.ts';
import { useFilesChangedRefresh } from './useFilesChangedRefresh.ts';
import { acceptAllChanges, rejectAllChanges } from './changeActions.ts';
import { clearPathDecisions, splitLiveFiles, stageHunksTargets, stageSelectedHunks } from './hunkSplit.ts';
import { ChangeFileSection, FileTypeBadge } from './changeFileSection.tsx';
import { CheckpointSection } from './checkpointSection.tsx';
import type { RecordView } from '../bridge/shapes/proposal.ts';
import { deriveChangesPane, gitChangeIsNew, gitChangeRows, gitCountLabel, togglePathSelection, withRecordNewFlags, type ChangesScope } from './changesStats.ts';
import './panes.css';

export interface DiffReviewPaneProps {
  path?: string;
  workspace?: string;
  hunks?: Hunk[];
  files?: ChangeFile[];
  /** Journal account for live `code_changes` + journal ops; defaults to AGENT_PANE_ACCOUNT. */
  account?: string;
  /** Diff selection handed to the main chat composer (Ctrl+L). */
  onAddToChat?: (ref: SelectionRef) => void;
  /** Diff selection handed to a side chat (Ctrl+Shift+S). */
  onAddToSideChat?: (ref: SelectionRef) => void;
}

/**
 * Changes review (UI-SPEC "Changes"): quantitative header (journal
 * totals from hunk lines + Uncommitted totals/rows from
 * `code_git_status`, via changesStats.ts), typed per-file rows with
 * New/revert/batch-checkbox, hunks, checkpoints, action bar. The
 * scope switch exists only when journal + git totals both exist;
 * checkbox selection scopes Accept/Reject/staging; revert is the
 * per-file journal reject. ⌘↵ / ⌘⇧⌫ accept/reject all-or-selected.
 */
export function DiffReviewPane({ path, workspace, hunks, files: filesProp, account = AGENT_PANE_ACCOUNT, onAddToChat, onAddToSideChat }: DiffReviewPaneProps) {
  const [reloadNonce, setReloadNonce] = useState(0);
  const reloadKey = reloadNonce + useFilesChangedRefresh();
  const changesState = useProjectChanges(account, reloadKey, workspace);
  const gitState = useProjectGitStatus(reloadKey, workspace);
  const files: ChangeFile[] = filesProp
    ?? (hunks ? [{ path: path ?? DIFF_PATH, hunks }]
      : changesState.status === 'ready' ? splitLiveFiles(changesState.files) : changesState.status === 'fixture' ? CHANGES_FILES : []);
  const isLive = !filesProp && !hunks && changesState.status === 'ready';
  const liveRecords: RecordView[] | null = isLive && changesState.status === 'ready' ? changesState.records : null;
  const displayFiles = withRecordNewFlags(files, liveRecords ?? []);
  const [decisions, setDecisions] = useState<Decisions>({});
  const [busyAction, setBusyAction] = useState<'accept' | 'reject' | 'hunks' | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [scopePref, setScopePref] = useState<ChangesScope>('agent');
  const rootRef = useRef<HTMLDivElement>(null);
  const { pill, clearSelection } = useSelectionPill(rootRef, (start, end) => {
    if (start.file && end.file && start.file !== end.file) return null;
    return selectionRefFromLines(start.file ?? end.file ?? path ?? DIFF_PATH, [start.line, end.line]);
  });
  const gitSummary = gitState.status === 'ready' ? gitState.summary : null;
  const derived = deriveChangesPane({ files: displayFiles, decisions, selectedPaths, scopePref, gitSummary });
  const { gitTotals, availableScopes, scope, primaryTotals, selectedEffective, scopedHunks, pending, reviewed, stageFiles } = derived;
  const selectedSet = new Set(selectedEffective);
  const scopeSelected = selectedEffective.length > 0;
  const stageTargets = isLive ? stageHunksTargets(stageFiles, decisions) : [];
  const canActOnFile = (f: ChangeFile): boolean => !liveRecords || liveRecords.some((r) => r.path === f.path);
  const revertTitle = liveRecords
    ? 'Reject all journal changes in this file (proposed dropped; applied reverted)'
    : 'Mark all hunks in this file rejected (local decision)';

  async function runLiveAction(kind: 'accept' | 'reject', records: RecordView[]): Promise<void> {
    if (busyAction !== null || records.length === 0) return;
    setBusyAction(kind); setActionMessage(null);
    try {
      const outcome = kind === 'accept' ? await acceptAllChanges(records, account) : await rejectAllChanges(records, account);
      if (outcome.done.length > 0) {
        setDecisions((d) => withPathDecisions(d, displayFiles, outcome.done.map((r) => r.path), kind === 'accept' ? 'accepted' : 'rejected'));
        setReloadNonce((n) => n + 1);
      }
      const parts: string[] = [];
      if (outcome.failures.length > 0) parts.push(`Failed: ${outcome.failures.map((f) => `${f.path} (${f.error})`).join('; ')}`);
      if (outcome.skipped.length > 0) parts.push(`${outcome.skipped.length} change(s) not ready to ${kind}.`);
      if (parts.length > 0) setActionMessage(parts.join(' '));
    } catch (e) { setActionMessage(e instanceof Error ? e.message : String(e)); }
    finally { setBusyAction(null); }
  }

  // Stage only ACCEPTED hunks per record, then reload; staged files reset to pending.
  async function runStageHunks(): Promise<void> {
    if (busyAction !== null || stageTargets.length === 0) return;
    setBusyAction('hunks'); setActionMessage(null);
    try {
      const outcome = await stageSelectedHunks(stageTargets, { account, root: workspace ?? await resolveProjectRoot() });
      if (outcome.donePaths.length > 0) {
        setDecisions((d) => clearPathDecisions(d, displayFiles, outcome.donePaths));
        setReloadNonce((n) => n + 1);
      }
      const parts = [
        ...(outcome.donePaths.length ? [`Staged accepted hunks in ${outcome.donePaths.length} file(s).`] : []),
        ...(outcome.failures.length ? [`Failed: ${outcome.failures.map((f) => `${f.path} (${f.error})`).join('; ')}`] : []),
      ];
      if (parts.length > 0) setActionMessage(parts.join(' '));
    } catch (e) { setActionMessage(e instanceof Error ? e.message : String(e)); }
    finally { setBusyAction(null); }
  }

  function recordsForSelection(): RecordView[] | null {
    if (!liveRecords) return null;
    return scopeSelected ? liveRecords.filter((r) => selectedSet.has(r.path)) : liveRecords;
  }

  function handleAcceptAll(): void {
    const records = recordsForSelection();
    if (records) { void runLiveAction('accept', records); return; }
    setDecisions((d) => acceptAll(scopedHunks, d));
  }

  function handleRejectAll(): void {
    const records = recordsForSelection();
    if (records) { void runLiveAction('reject', records); return; }
    setDecisions((d) => rejectAll(scopedHunks, d));
  }

  /** Per-file revert arrow: this file's journal reject (live) or local reject marks. */
  function handleRevertFile(filePath: string): void {
    if (liveRecords) { void runLiveAction('reject', liveRecords.filter((r) => r.path === filePath)); return; }
    setDecisions((d) => withPathDecisions(d, displayFiles, [filePath], 'rejected'));
  }

  const onPaneKey = (e: React.KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    const key = e.key.toLowerCase();
    if (pill && key === 'l' && !e.shiftKey) {
      e.preventDefault(); onAddToChat?.(pill.ref); clearSelection();
    } else if (pill && e.shiftKey && key === 's') {
      e.preventDefault(); onAddToSideChat?.(pill.ref); clearSelection();
    } else if (e.key === 'Enter') {
      e.preventDefault(); handleAcceptAll();
    } else if (e.key === 'Backspace' && e.shiftKey) {
      e.preventDefault(); handleRejectAll();
    }
  };

  if (!filesProp && !hunks && (changesState.status === 'loading' || changesState.status === 'error')) {
    return (
      <div className="rp" aria-label="Diff review"><div className="rp-empty">
        <FileDiff aria-hidden /><span>{changesState.status === 'loading' ? 'Loading changes…' : changesState.error}</span>
      </div></div>
    );
  }
  if (displayFiles.length === 0 && scope !== 'uncommitted') {
    return (
      <div className="rp" aria-label="Diff review"><div className="rp-empty">
        <FileDiff aria-hidden /><span>No changes to review</span>
      </div></div>
    );
  }

  return (
    <div className="rp" aria-label="Diff review" tabIndex={0} onKeyDown={onPaneKey} ref={rootRef}
      onDragStart={(e) => { if (pill) setSelectionRefDrag(e, pill.ref); }}>
      <div className="rp-changes-head">
        {availableScopes.length > 1 ? (
          <select
            className="rp-scope-btn" aria-label="Changes scope" value={scope}
            title="Agent scope = journal review list; Uncommitted = git status rows/totals (no staged/unstaged split)"
            onChange={(e) => setScopePref(e.target.value as ChangesScope)}
          >
            <option value="agent">{agentLabelFor(isLive)}</option>
            <option value="uncommitted">Uncommitted</option>
          </select>
        ) : (
          <span className="rp-scope-btn" title="Net changes from the agent's journal">
            <ArrowLeftRight size={13} aria-hidden /><span>{scope === 'uncommitted' ? 'Uncommitted' : agentLabelFor(isLive)}</span>
          </span>
        )}
        <span className="rp-file-stats">
          <span className="rp-stat-add">+{primaryTotals.added}</span>{' '}<span className="rp-stat-del">−{primaryTotals.removed}</span>
        </span>
        {scope === 'agent' && gitTotals ? (
          <span className="rp-kbd-hint" title="Whole-tree totals from code_git_status (GitSummary added/deletedLines); omitted when unavailable or binary">
            {' '}Uncommitted <span className="rp-stat-add">+{gitTotals.added}</span>{' '}<span className="rp-stat-del">−{gitTotals.removed}</span> (git status)
          </span>
        ) : null}
        <span className="rp-crumbs-spacer" />
      </div>

      {scope === 'uncommitted' && gitSummary ? (
        <div className="rp-diff-scroll">
          <p className="rp-kbd-hint" style={{ margin: '8px 14px' }}>
            From git status (code_git_status): paths and line counts only — no hunk content; journal review is in {agentLabelFor(isLive)}.
          </p>
          {gitChangeRows(gitSummary).length === 0 ? <p className="rp-kbd-hint" style={{ margin: '8px 14px' }}>No uncommitted git changes</p> : null}
          {gitChangeRows(gitSummary).map((row) => (
            <div key={row.path} className="rp-file-head" title={`git status: index '${row.index}' · worktree '${row.worktree}' · ${row.kind}`}>
              <FileTypeBadge path={row.path} />
              <span className="rp-file-path">{row.path}</span>
              <span className="rp-file-stats">
                <span className="rp-stat-add">+{gitCountLabel(row.added)}</span>{' '}<span className="rp-stat-del">−{gitCountLabel(row.deleted)}</span>
              </span>
              {gitChangeIsNew(row) ? <span className="rp-new-badge">New</span> : null}
            </div>
          ))}
        </div>
      ) : (
        <div className="rp-diff-scroll">
          {displayFiles.map((file) => (
            <ChangeFileSection
              key={file.path} file={file} decisions={decisions} linesDraggable={!!pill}
              onDecision={(hunkId, decision) => setDecisions((d) => withDecision(d, hunkId, decision))}
              selected={selectedSet.has(file.path)}
              onToggleSelected={canActOnFile(file) ? (p) => setSelectedPaths((prev) => togglePathSelection(prev, p)) : undefined}
              onRevertFile={canActOnFile(file) ? handleRevertFile : undefined}
              revertDisabled={busyAction !== null} revertTitle={revertTitle}
            />
          ))}
        </div>
      )}

      {isLive && scope === 'agent' ? <CheckpointSection onRestored={() => setReloadNonce((n) => n + 1)} /> : null}

      {scope === 'uncommitted' ? (
        <div className="rp-diff-bar">
          <span>{primaryTotals.files} file{primaryTotals.files === 1 ? '' : 's'} in git status · journal actions apply in {agentLabelFor(isLive)}</span>
          <span className="rp-diff-bar-spacer" />
        </div>
      ) : (
        <div className="rp-diff-bar">
          <span>
            {displayFiles.length} file{displayFiles.length === 1 ? '' : 's'} · {pending.length} hunk{pending.length === 1 ? '' : 's'} pending
            {reviewed > 0 ? ` · ${reviewed} reviewed` : ''}{scopeSelected ? ` · ${selectedEffective.length} selected` : ''}
          </span>
          {actionMessage ? <span className="rp-diff-action-msg" role="status">{actionMessage}</span> : null}
          <span className="rp-diff-bar-spacer" />
          <span className="rp-kbd-hint">⌘↵ accept {scopeSelected ? 'selected' : 'all'}</span>
          {isLive && reviewed > 0 ? (
            <button type="button" className="rp-btn" disabled={busyAction !== null || stageTargets.length === 0}
              title={`Stage only accepted hunks — rejected and pending hunks are left out (code_stage_hunks), then reload changes${scopeSelected ? '; checkbox selection limits staging to selected files' : ''}`}
              onClick={() => void runStageHunks()}>
              <Check aria-hidden /> Apply selected hunks
            </button>
          ) : null}
          <button type="button" className="rp-btn" disabled={pending.length === 0 || busyAction !== null}
            title={scopeSelected ? 'Reject journal changes in selected files only' : undefined} onClick={handleRejectAll}>
            <X aria-hidden /> Reject {scopeSelected ? 'selected' : 'all'}
          </button>
          <button type="button" className="rp-btn rp-btn-primary" disabled={pending.length === 0 || busyAction !== null}
            title={scopeSelected ? 'Accept journal changes in selected files only' : undefined} onClick={handleAcceptAll}>
            <Check aria-hidden /> Accept {scopeSelected ? 'selected' : 'all'}
          </button>
        </div>
      )}

      {pill && (onAddToChat || onAddToSideChat) ? (
        <SelectionPill pill={pill} onAddToChat={onAddToChat} onAddToSideChat={onAddToSideChat} onPick={() => clearSelection()} />
      ) : null}
    </div>
  );
}

function agentLabelFor(isLive: boolean): string {
  return isLive ? 'Agent changes' : 'Last Agent Turn';
}
