// Pure rail model (tasks spec T-01/T-11/T-13): entry projection
// from landed session records, the default content scan (S2-21
// shape), fuzzy/filter/sort derivation, and lifecycle guards. All
// status derivation funnels through taskStatus.ts — this module
// never re-derives a status. Cost/token sorts are refused honestly
// (disabled in the UI) because no seam supplies exact figures.

import { summarizeTask, type TaskSummary } from '../store/summaries.ts';
import {
  queuedPromptOf, toTaskSummaryInput, type TaskRecord,
} from '../session/record/schema.ts';
import {
  deriveTaskStatus, type TaskStatusContext, type TaskStatusFacts, type TaskStatusView,
} from './taskStatus.ts';
import type { GoalChipGoal } from './goalModel.ts';

export interface TaskRailEntry extends TaskStatusFacts {
  summary: TaskSummary;
  favorite: boolean;
  archived: boolean;
  /** Landed S2-22 minimal goal record, when one is recorded. */
  goal: GoalChipGoal | null;
}

export function buildRailEntries(tasks: readonly TaskRecord[]): TaskRailEntry[] {
  return tasks.map((task) => {
    const approval = task.pendingApproval;
    const entry: TaskRailEntry = {
      summary: summarizeTask(toTaskSummaryInput(task)),
      favorite: task.favorite === true,
      archived: typeof task.archivedAt === 'number' && Number.isFinite(task.archivedAt),
      pendingApproval: approval !== undefined,
      parkedFollowUp: queuedPromptOf(task) !== null,
      goal: task.goal !== undefined ? { ...task.goal } : null,
    };
    if (approval !== undefined) {
      entry.pendingCallId = approval.callId;
      if (approval.tool !== undefined) entry.pendingTool = approval.tool;
      if (approval.prompt !== undefined) entry.pendingPrompt = approval.prompt;
    }
    return entry;
  });
}

// --- Default content scan (S2-21 result shape; substring seam) -------
export interface TaskContentMatch { taskId: string; turnIndex: number; role: string; excerpt: string }
export interface TaskContentQueryResult {
  matches: TaskContentMatch[]; scannedTasks: number; omittedTasks: number;
  scannedTurns: number; omittedMatches: number;
}
export interface ScanOptions { maxTasks?: number; maxMatchesPerTask?: number }

/**
 * In-memory fallback scan with the same semantics as the landed
 * session adapter (case-insensitive substring over turn content and
 * tool calls, bounded with explicit scanned/omitted counts). The
 * rail prefers an injected session queryContent when supplied.
 */
export function scanTaskRecords(tasks: readonly TaskRecord[], query: string, opts: ScanOptions = {}): TaskContentQueryResult {
  const result: TaskContentQueryResult = {
    matches: [], scannedTasks: 0, omittedTasks: 0, scannedTurns: 0, omittedMatches: 0,
  };
  const needle = query.toLowerCase();
  if (needle === '') return result;
  const maxTasks = opts.maxTasks ?? 200;
  const maxMatches = opts.maxMatchesPerTask ?? 20;
  for (const [taskIndex, task] of tasks.entries()) {
    if (taskIndex >= maxTasks) {
      result.omittedTasks = tasks.length - maxTasks;
      break;
    }
    result.scannedTasks += 1;
    let taskMatches = 0;
    task.turns.forEach((turn, turnIndex) => {
      result.scannedTurns += 1;
      const haystacks = [turn.content, ...(turn.calls ?? []).map((call) => `${call.name} ${call.arguments}`)];
      const at = haystacks
        .map((text) => text.toLowerCase().indexOf(needle))
        .find((index) => index >= 0);
      if (at === undefined) return;
      if (taskMatches >= maxMatches) {
        result.omittedMatches += 1;
        return;
      }
      taskMatches += 1;
      const start = Math.max(0, Math.min(at, turn.content.length) - 40);
      const end = Math.min(turn.content.length, Math.min(at, turn.content.length) + 80);
      result.matches.push({
        taskId: task.id, turnIndex, role: turn.role,
        excerpt: turn.content.slice(start, end),
      });
    });
  }
  return result;
}

// --- Fuzzy scoring (title/status immediate filter, T-11) -------------

/**
 * Greedy subsequence fuzzy score: -1 when the query is not a
 * subsequence. Bonuses for consecutive hits and hits at word
 * boundaries keep exact substrings ahead of scattered letters.
 */
export function fuzzyScore(query: string, text: string): number {
  const needle = query.toLowerCase();
  const haystack = text.toLowerCase();
  if (needle === '') return 0;
  let score = 0;
  let qi = 0;
  let prevHit = -2;
  for (let i = 0; i < haystack.length && qi < needle.length; i += 1) {
    if (haystack[i] !== needle[qi]) continue;
    score += 1;
    if (i === prevHit + 1) score += 3;
    const before = i === 0 ? '' : haystack[i - 1];
    if (i === 0 || ' /-_[]().'.includes(before)) score += 2;
    prevHit = i;
    qi += 1;
  }
  return qi === needle.length ? score : -1;
}

// --- Filter / sort derivation -----------------------------------------

export type TaskRailSort = 'recent-newest' | 'recent-oldest' | 'status' | 'title' | 'favorites-first' | 'relevant';

/** UX default-on point only — controls exist at every count (T-11). */
export const RAIL_FILTER_EXPAND_THRESHOLD = 50;

export function railControlsExpandedByDefault(taskCount: number): boolean {
  return Number.isFinite(taskCount) && taskCount >= RAIL_FILTER_EXPAND_THRESHOLD;
}

export function defaultRailSort(taskCount: number): TaskRailSort {
  return railControlsExpandedByDefault(taskCount) ? 'favorites-first' : 'recent-newest';
}

export const COST_SORT_UNAVAILABLE_REASON = 'cost/token figures unavailable';

export interface RailFilterOptions extends TaskStatusContext {
  query?: string; favoritesOnly?: boolean; showArchived?: boolean;
  sort?: TaskRailSort; content?: TaskContentQueryResult | null;
}
export interface TaskRailRow { entry: TaskRailEntry; status: TaskStatusView; relevance: number; snippets: TaskContentMatch[] }

function updatedAtOf(entry: TaskRailEntry): number {
  const value = entry.summary.updatedAt;
  return typeof value === 'number' && Number.isFinite(value) ? value : Number.NEGATIVE_INFINITY;
}

export function filterRailEntries(
  entries: readonly TaskRailEntry[],
  opts: RailFilterOptions = {},
): TaskRailRow[] {
  const query = (opts.query ?? '').trim();
  const sort: TaskRailSort = opts.sort ?? 'recent-newest';
  const contentByTask = new Map<string, TaskContentMatch[]>();
  if (opts.content) {
    for (const match of opts.content.matches) {
      const list = contentByTask.get(match.taskId) ?? [];
      list.push(match);
      contentByTask.set(match.taskId, list);
    }
  }
  const rows: TaskRailRow[] = [];
  for (const entry of entries) {
    if (entry.archived && opts.showArchived !== true) continue;
    if (opts.favoritesOnly === true && !entry.favorite) continue;
    const status = deriveTaskStatus(entry.summary, entry, opts);
    const snippets = contentByTask.get(entry.summary.id) ?? [];
    let relevance = 0;
    if (query !== '') {
      const titleScore = fuzzyScore(query, entry.summary.title);
      const statusScore = fuzzyScore(query, status.label);
      if (titleScore < 0 && statusScore < 0 && snippets.length === 0) continue;
      relevance = (titleScore >= 0 ? 50 + titleScore : 0)
        + (statusScore >= 0 ? 40 + statusScore : 0)
        + Math.min(snippets.length, 5) * 15;
    }
    rows.push({ entry, status, relevance, snippets });
  }
  const byRecentDesc = (a: TaskRailRow, b: TaskRailRow): number =>
    updatedAtOf(b.entry) - updatedAtOf(a.entry);
  const byTitle = (a: TaskRailRow, b: TaskRailRow): number =>
    a.entry.summary.title.localeCompare(b.entry.summary.title);
  switch (sort) {
    case 'recent-oldest':
      rows.sort((a, b) => updatedAtOf(a.entry) - updatedAtOf(b.entry) || byTitle(a, b));
      break;
    case 'status':
      rows.sort((a, b) => a.status.rank - b.status.rank || byRecentDesc(a, b) || byTitle(a, b));
      break;
    case 'title':
      rows.sort(byTitle);
      break;
    case 'favorites-first':
      rows.sort((a, b) =>
        Number(b.entry.favorite) - Number(a.entry.favorite) || byRecentDesc(a, b) || byTitle(a, b));
      break;
    case 'relevant':
      rows.sort((a, b) =>
        b.relevance - a.relevance || byRecentDesc(a, b) || byTitle(a, b));
      break;
    default:
      rows.sort((a, b) => byRecentDesc(a, b) || byTitle(a, b));
  }
  return rows;
}

// --- Lifecycle guards (T-13) ------------------------------------------

export type TaskLifecycleVerb = 'archive' | 'unarchive' | 'delete' | 'rename' | 'favorite';

export interface LifecycleGuard {
  allowed: boolean;
  reason: string | null;
}

function busyReason(status: TaskStatusView): string | null {
  if (status.kind === 'running' || status.kind === 'stopping') {
    return 'A running task cannot do that yet — wait for it to settle first.';
  }
  if (status.kind === 'plan-awaiting-review') {
    return 'This task has a plan awaiting review — decide it in the conversation first.';
  }
  if (status.kind === 'action-required') {
    return 'This task is waiting on a decision — decide it in the conversation first.';
  }
  return null;
}

export function taskLifecycleGuard(
  entry: TaskRailEntry,
  status: TaskStatusView,
  verb: TaskLifecycleVerb,
): LifecycleGuard {
  if (verb === 'rename' || verb === 'favorite' || verb === 'unarchive') {
    return { allowed: true, reason: null };
  }
  if (verb === 'archive') {
    const reason = busyReason(status);
    return reason === null
      ? { allowed: true, reason: null }
      : { allowed: false, reason };
  }
  // delete: permanent; refused while busy, and favorites are protected.
  const reason = busyReason(status);
  if (reason !== null) return { allowed: false, reason };
  if (entry.favorite) {
    return {
      allowed: false,
      reason: 'Favorited tasks are protected from deletion — remove the star first.',
    };
  }
  return { allowed: true, reason: null };
}

/** Empty rename clears the stored title back to the derived fallback. */
export function normalizeRename(raw: string): string | null {
  const trimmed = raw.trim();
  return trimmed === '' ? null : trimmed;
}

export function deleteConfirmationText(entry: TaskRailEntry): string {
  return `Delete "${entry.summary.title}" permanently? This cannot be undone.`
    + ' Archiving hides a task reversibly instead.';
}
