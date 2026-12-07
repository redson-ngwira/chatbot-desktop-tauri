// Task rail (T-01/T-08/T-11; PLAN F10-T1): shell-slot surface with
// active/recent grouping, new-task action, honest empty states and
// the always-present filter. Filtering runs on title/status text
// immediately and through the injected S2-21 content query (default
// in-memory scan of supplied records); sorts cover recent both ways,
// status, title, favorites-first, and relevance for query results.
// Cost/token sorts stay disabled with their reason. Controls exist
// at every count and auto-expand at 50+ tasks. No checklist strip
// (Folder 12 owns it); no fleet surface now (Folder 18).

import { useEffect, useMemo, useRef, useState } from 'react';
import type { TaskRecord } from '../session/record/schema.ts';
import { derivePendingInbox, type PendingInboxRow } from './taskStatus.ts';
import {
  buildRailEntries, COST_SORT_UNAVAILABLE_REASON, defaultRailSort,
  filterRailEntries, railControlsExpandedByDefault, scanTaskRecords,
  type TaskContentQueryResult, type TaskRailEntry, type TaskRailSort,
} from './railModel.ts';
import { TaskRow, type TaskLifecycleResult } from './TaskRow.tsx';
import { PendingInbox } from './PendingInbox.tsx';
import { GoalChip } from './GoalChip.tsx';
import type { GoalSaveResult } from './goalModel.ts';
import './tasks.css';

export interface TaskRailProps {
  /** Rail rows; derived from tasks when omitted. */
  entries?: readonly TaskRailEntry[];
  /** Session records (entry projection + default content scan). */
  tasks?: readonly TaskRecord[];
  activeTaskId?: string | null;
  nowMs?: number;
  initialSort?: TaskRailSort;
  /** Session content query (S2-21); defaults to scanning tasks. */
  queryContent?(query: string): Promise<TaskContentQueryResult>;
  onOpenTask?(taskId: string): void;
  onNewTask?(): void;
  onRenameTask?(taskId: string, title: string | null): TaskLifecycleResult | Promise<TaskLifecycleResult>;
  onSetArchived?(taskId: string, archived: boolean): TaskLifecycleResult | Promise<TaskLifecycleResult>;
  onSetFavorite?(taskId: string, favorite: boolean): TaskLifecycleResult | Promise<TaskLifecycleResult>;
  onDeleteTask?(taskId: string): TaskLifecycleResult | Promise<TaskLifecycleResult>;
  /** Parent-wired jump from the inbox to a conversation decision. */
  onJumpToDecision?(taskId: string, row: PendingInboxRow): void;
  /** Active-task goal save seam (session S2-22); null clears. */
  onSaveGoal?(taskId: string, text: string | null): GoalSaveResult | Promise<GoalSaveResult>;
  onResumeGoal?(taskId: string): void;
  onPauseGoal?(taskId: string): void;
  canResumeGoal?: boolean;
}
function NewTaskButton(props: { onNewTask?: () => void; label: string }) {
  return (
    <button type="button" className="cm-tasks-new" disabled={props.onNewTask === undefined}
      title={props.onNewTask === undefined ? 'New task is wired by the workspace host.' : 'Start a new task'}
      onClick={() => props.onNewTask?.()}>{props.label}</button>
  );
}
const SORT_OPTIONS: readonly { value: TaskRailSort; label: string }[] = [
  { value: 'recent-newest', label: 'Recent first' },
  { value: 'recent-oldest', label: 'Oldest first' },
  { value: 'status', label: 'Status' },
  { value: 'title', label: 'Title' },
  { value: 'favorites-first', label: 'Favorites first' },
  { value: 'relevant', label: 'Most relevant' },
];
export function TaskRail(props: TaskRailProps) {
  const entries = useMemo<readonly TaskRailEntry[]>(
    () => props.entries ?? (props.tasks !== undefined ? buildRailEntries(props.tasks) : []),
    [props.entries, props.tasks],
  );
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [expanded, setExpanded] = useState(() => railControlsExpandedByDefault(entries.length));
  const [sort, setSort] = useState<TaskRailSort>(() => props.initialSort ?? defaultRailSort(entries.length));
  const sortTouchedRef = useRef(false);
  const prevCountRef = useRef(entries.length);
  const [viewed, setViewed] = useState<ReadonlySet<string>>(() => new Set());
  const [content, setContent] = useState<{ forQuery: string; result: TaskContentQueryResult } | null>(null);
  const [tickNow, setTickNow] = useState(() => Date.now());
  const now = props.nowMs ?? tickNow;
  useEffect(() => {
    if (props.nowMs !== undefined) return;
    const timer = setInterval(() => setTickNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [props.nowMs]);
  // Crossing the 50-task UX threshold expands controls once (T-11);
  // the user may collapse them again afterwards.
  useEffect(() => {
    const prev = prevCountRef.current;
    prevCountRef.current = entries.length;
    if (prev < 50 && entries.length >= 50) {
      setExpanded(true);
      if (!sortTouchedRef.current) setSort('favorites-first');
    }
  }, [entries.length]);
  // Content query through the injected seam, generation-guarded.
  const tasksRef = useRef(props.tasks); tasksRef.current = props.tasks;
  const queryContentRef = useRef(props.queryContent); queryContentRef.current = props.queryContent;
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === '') {
      setContent(null);
      return;
    }
    let cancelled = false;
    const run = async (): Promise<void> => {
      try {
        const injected = queryContentRef.current;
        const result = injected !== undefined
          ? await injected(trimmed)
          : scanTaskRecords(tasksRef.current ?? [], trimmed);
        if (!cancelled) setContent({ forQuery: trimmed, result });
      } catch {
        if (!cancelled) setContent({ forQuery: trimmed, result: { matches: [], scannedTasks: 0, omittedTasks: 0, scannedTurns: 0, omittedMatches: 0 } });
      }
    };
    void run();
    return () => { cancelled = true; };
  }, [query]);

  const activeTaskId = props.activeTaskId ?? null;
  const openTask = (taskId: string): void => {
    setViewed((prev) => (prev.has(taskId) ? prev : new Set(prev).add(taskId)));
    props.onOpenTask?.(taskId);
  };

  const onQueryChange = (value: string): void => {
    if (query.trim() === '' && value.trim() !== '' && !sortTouchedRef.current) setSort('relevant');
    setQuery(value);
  };
  const onSortChange = (value: string): void => { sortTouchedRef.current = true; setSort(value as TaskRailSort); };

  const contentResult = content !== null && content.forQuery === query.trim()
    ? content.result
    : null;
  const rows = useMemo(
    () => filterRailEntries(entries, {
      query, favoritesOnly, showArchived, sort,
      content: contentResult,
      nowMs: now, activeTaskId, viewedTaskIds: viewed,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, query, favoritesOnly, showArchived, sort, contentResult, now, activeTaskId, viewed],
  );
  const pendingCount = useMemo(
    () => derivePendingInbox(entries, { nowMs: now, activeTaskId, viewedTaskIds: viewed }).pendingRowCount,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, now, activeTaskId, viewed],
  );
  const activeEntry = entries.find((entry) => entry.summary.id === activeTaskId) ?? null;
  const grouped = query.trim() === ''
    && (sort === 'recent-newest' || sort === 'recent-oldest' || sort === 'favorites-first');
  const activeRow = grouped ? rows.find((row) => row.entry.summary.id === activeTaskId) : undefined;
  const restRows = activeRow !== undefined ? rows.filter((row) => row !== activeRow) : rows;
  const allArchived = entries.length > 0 && entries.every((entry) => entry.archived);

  const renderRow = (row: (typeof rows)[number]) => (
    <TaskRow key={row.entry.summary.id} entry={row.entry} status={row.status}
      active={row.entry.summary.id === activeTaskId} snippets={row.snippets}
      onOpen={openTask}
      onRename={props.onRenameTask}
      onSetArchived={props.onSetArchived}
      onSetFavorite={props.onSetFavorite}
      onDeleteTask={props.onDeleteTask} />
  );

  return (
    <section className="cm-tasks" aria-label="Tasks">
      <div className="cm-tasks-head">
        <p className="cm-tasks-heading">
          <span>Tasks</span>
          {pendingCount > 0 ? (
            <span className="cm-tasks-badge" aria-label={`${pendingCount} pending`}>{pendingCount}</span>
          ) : null}
        </p>
        <NewTaskButton label="New task" onNewTask={props.onNewTask} />
      </div>

      <GoalChip goal={activeEntry?.goal ?? null} taskId={activeEntry?.summary.id}
        canResumeComplete={props.canResumeGoal}
        onResume={activeEntry ? () => props.onResumeGoal?.(activeEntry.summary.id) : undefined}
        onPause={activeEntry ? () => props.onPauseGoal?.(activeEntry.summary.id) : undefined}
        onSaveGoal={activeEntry && props.onSaveGoal !== undefined ? (text) => props.onSaveGoal?.(activeEntry.summary.id, text) : undefined} />

      <div className="cm-tasks-controls">
        <label className="cm-tasks-sr" htmlFor="cm-tasks-filter">Filter tasks</label>
        <input id="cm-tasks-filter" className="cm-tasks-filter" value={query}
          placeholder="Filter by title, status, or content…" onChange={(e) => onQueryChange(e.target.value)} />
        <button type="button" className="cm-tasks-toggle" aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}>Filter and sort</button>
        {expanded ? (
          <div className="cm-tasks-expanded">
            <label className="cm-tasks-field">
              <span>Sort</span>
              <select className="cm-tasks-select" value={sort}
                onChange={(e) => onSortChange(e.target.value)}>
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
                <option disabled value="cost">Most expensive — {COST_SORT_UNAVAILABLE_REASON}</option>
                <option disabled value="tokens">Most tokens — {COST_SORT_UNAVAILABLE_REASON}</option>
              </select>
            </label>
            <label className="cm-tasks-check">
              <input type="checkbox" checked={favoritesOnly} onChange={(e) => setFavoritesOnly(e.target.checked)} /> Favorites only
            </label>
            <label className="cm-tasks-check">
              <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived
            </label>
          </div>
        ) : null}
        {contentResult !== null ? (
          <p className="cm-tasks-foot">
            Content scan: {contentResult.scannedTasks} tasks scanned
            {contentResult.omittedTasks > 0 ? `, ${contentResult.omittedTasks} omitted` : ''}.
          </p>
        ) : null}
      </div>

      <div className="cm-tasks-list">
        {entries.length === 0 ? (
          <div className="cm-tasks-empty">
            <p>No tasks yet. Start a task and its live status, pending decisions and elapsed time will show here.</p>
            <NewTaskButton label="Start a new task" onNewTask={props.onNewTask} />
          </div>
        ) : rows.length === 0 ? (
          <p className="cm-tasks-empty" role="status">
            {allArchived && !showArchived
              ? 'All tasks are archived. Show archived to restore one.'
              : favoritesOnly
                ? 'No favorited tasks match.'
                : `No tasks match “${query.trim()}”.`}
          </p>
        ) : activeRow !== undefined ? (
          <>
            <p className="cm-tasks-group-label">Current task</p>
            {renderRow(activeRow)}
            {restRows.length > 0 ? <p className="cm-tasks-group-label">Recent</p> : null}
            {restRows.map(renderRow)}
          </>
        ) : (
          rows.map(renderRow)
        )}
      </div>

      <PendingInbox entries={entries} activeTaskId={activeTaskId} viewedTaskIds={viewed} nowMs={now}
        onJumpToDecision={(taskId, row) => { openTask(taskId); props.onJumpToDecision?.(taskId, row); }}
        onOpenTask={openTask} />
    </section>
  );
}
