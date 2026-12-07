// Rail-model fixtures (T-01/T-11/T-13): entry projection, default
// content scan counts, fuzzy ranking, filter/sorts/favorites,
// the 50-task expansion default, and lifecycle guards.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TaskSummary } from '../store/summaries.ts';
import type { TaskRecord } from '../session/record/schema.ts';
import { deriveTaskStatus } from './taskStatus.ts';
import {
  buildRailEntries, defaultRailSort, filterRailEntries, fuzzyScore,
  normalizeRename, railControlsExpandedByDefault, scanTaskRecords,
  taskLifecycleGuard, type TaskRailEntry,
} from './railModel.ts';

function entry(over: Partial<TaskRailEntry> = {}, summaryOver: Partial<TaskSummary> = {}): TaskRailEntry {
  const summary: TaskSummary = {
    id: 't1', title: 'Task', derivedStatus: 'done', pendingCount: 0, updatedAt: 100,
    ...summaryOver,
  };
  return {
    summary, favorite: false, archived: false,
    pendingApproval: false, parkedFollowUp: false, goal: null, ...over,
  };
}

function record(over: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: 't1',
    turns: [{ role: 'user', content: 'Fix the needle loader' }],
    ...over,
  };
}

describe('buildRailEntries projection', () => {
  it('derives summary, favorite/archive flags, pending facts and goal', () => {
    const [built] = buildRailEntries([record({
      favorite: true,
      archivedAt: 42,
      pendingApproval: { callId: 'c9', directory: '/w', tool: 'read_file' },
      goal: { text: 'Ship it', updatedAt: 7 },
      updatedAtMs: 99,
      turns: [
        { role: 'user', content: 'Fix it', startedAtMs: 0, finishedAtMs: 5 },
      ],
    })]);
    assert.equal(built.favorite, true);
    assert.equal(built.archived, true);
    assert.equal(built.pendingApproval, true);
    assert.equal(built.pendingCallId, 'c9');
    assert.equal(built.summary.pendingCount, 1);
    assert.equal(built.summary.elapsedMs, 5);
    assert.deepEqual(built.goal, { text: 'Ship it', updatedAt: 7 });
  });
});

describe('scanTaskRecords default content seam (S2-21 shape)', () => {
  it('matches content and tool calls, counts scanned/omitted, no match on empty', () => {
    const tasks = [
      record({ id: 'a', turns: [{ role: 'user', content: 'alpha needle beta' }] }),
      record({
        id: 'b',
        turns: [{ role: 'assistant', content: '', calls: [{ id: 'c1', name: 'read_file', arguments: '{"path":"needle.md"}' }] }],
      }),
    ];
    const result = scanTaskRecords(tasks, 'NEEDLE');
    assert.equal(result.matches.length, 2);
    assert.equal(result.scannedTasks, 2);
    assert.equal(result.omittedTasks, 0);
    assert.equal(scanTaskRecords(tasks, '').matches.length, 0);
    const bounded = scanTaskRecords(tasks, 'needle', { maxTasks: 1 });
    assert.equal(bounded.scannedTasks, 1);
    assert.equal(bounded.omittedTasks, 1);
  });
});

describe('fuzzyScore ranking', () => {
  it('exact substrings beat scattered subsequences; non-subsequence fails', () => {
    const exact = fuzzyScore('needle', 'the needle file');
    const scattered = fuzzyScore('needle', 'n-ex-e-e-d-l-e-x');
    assert.ok(exact > scattered);
    assert.equal(fuzzyScore('needle', 'nothing alike'), -1);
    assert.equal(fuzzyScore('', 'anything'), 0);
    assert.ok(fuzzyScore('src', 'src/main.ts') > fuzzyScore('src', 's…r…c…'));
  });
});

describe('filterRailEntries (T-11)', () => {
  const entries = [
    entry({}, { id: 'run', title: 'Alpha work', derivedStatus: 'running', updatedAt: 300 }),
    entry({}, { id: 'done', title: 'Needle loader fix', derivedStatus: 'done', updatedAt: 200 }),
    entry({ favorite: true }, { id: 'fav', title: 'Beta chore', derivedStatus: 'unknown', updatedAt: 100 }),
    entry({ archived: true }, { id: 'arch', title: 'Old needle', derivedStatus: 'done', updatedAt: 400 }),
  ];

  it('hides archived by default, shows them on request', () => {
    assert.equal(filterRailEntries(entries).some((r) => r.entry.summary.id === 'arch'), false);
    assert.equal(
      filterRailEntries(entries, { showArchived: true }).some((r) => r.entry.summary.id === 'arch'),
      true,
    );
  });

  it('immediate filter matches title/status text; content matches carry snippets', () => {
    const byStatus = filterRailEntries(entries, { query: 'Running' });
    assert.deepEqual(byStatus.map((r) => r.entry.summary.id), ['run']);
    const byTitle = filterRailEntries(entries, { query: 'needle' });
    assert.deepEqual(byTitle.map((r) => r.entry.summary.id), ['done']);
    const content = {
      matches: [{ taskId: 'run', turnIndex: 2, role: 'user', excerpt: '…needle…' }],
      scannedTasks: 4, omittedTasks: 0, scannedTurns: 9, omittedMatches: 0,
    };
    const withContent = filterRailEntries(entries, { query: 'needle', content, sort: 'relevant' });
    assert.equal(withContent[0].entry.summary.id, 'done'); // title match ranks first
    const contentRow = withContent.find((r) => r.entry.summary.id === 'run');
    assert.equal(contentRow?.snippets[0].excerpt, '…needle…');
    assert.equal(contentRow?.snippets[0].turnIndex, 2);
  });

  it('favorites-only shows starred tasks only', () => {
    const rows = filterRailEntries(entries, { favoritesOnly: true });
    assert.deepEqual(rows.map((r) => r.entry.summary.id), ['fav']);
  });

  it('sorts: recent both ways, status precedence, title, favorites-first', () => {
    const ids = (rows: ReturnType<typeof filterRailEntries>): string[] =>
      rows.map((r) => r.entry.summary.id);
    assert.deepEqual(ids(filterRailEntries(entries)), ['run', 'done', 'fav']);
    assert.deepEqual(ids(filterRailEntries(entries, { sort: 'recent-oldest' })), ['fav', 'done', 'run']);
    assert.deepEqual(ids(filterRailEntries(entries, { sort: 'status' })), ['run', 'done', 'fav']);
    assert.deepEqual(ids(filterRailEntries(entries, { sort: 'title' })), ['run', 'fav', 'done']);
    assert.deepEqual(ids(filterRailEntries(entries, { sort: 'favorites-first' })), ['fav', 'run', 'done']);
  });

  it('status sort puts action-required ahead of running and done-unseen', () => {
    const mixed = [
      entry({}, { id: 'done', derivedStatus: 'done', title: 'D' }),
      entry({}, { id: 'run', derivedStatus: 'running', title: 'R' }),
      entry({ pendingApproval: true }, { id: 'act', derivedStatus: 'running', title: 'A' }),
    ];
    const ids = filterRailEntries(mixed, { sort: 'status' }).map((r) => r.entry.summary.id);
    assert.deepEqual(ids, ['act', 'run', 'done']);
  });
});

describe('50-task threshold is a UX default only (T-11)', () => {
  it('controls default-expanded at 50, collapsed below; defaults follow', () => {
    assert.equal(railControlsExpandedByDefault(49), false);
    assert.equal(railControlsExpandedByDefault(50), true);
    assert.equal(railControlsExpandedByDefault(0), false);
    assert.equal(defaultRailSort(49), 'recent-newest');
    assert.equal(defaultRailSort(60), 'favorites-first');
  });
});

describe('lifecycle guards (T-13)', () => {
  it('running task refuses archive and delete with the reason spoken', () => {
    const running = entry({}, { derivedStatus: 'running' });
    const status = deriveTaskStatus(running.summary, running);
    const archive = taskLifecycleGuard(running, status, 'archive');
    assert.equal(archive.allowed, false);
    assert.ok(/settle/.test(archive.reason ?? ''));
    assert.equal(taskLifecycleGuard(running, status, 'delete').allowed, false);
  });

  it('stopping and action-required tasks refuse archive too', () => {
    const stopping = entry({ stopping: true }, { derivedStatus: 'running' });
    assert.equal(
      taskLifecycleGuard(stopping, deriveTaskStatus(stopping.summary, stopping), 'archive').allowed,
      false,
    );
    const waiting = entry({ pendingApproval: true }, { derivedStatus: 'running' });
    assert.equal(
      taskLifecycleGuard(waiting, deriveTaskStatus(waiting.summary, waiting), 'archive').allowed,
      false,
    );
  });

  it('favorite protects from deletion; settled unfavorited may delete', () => {
    const done = entry({}, { derivedStatus: 'done' });
    const doneStatus = deriveTaskStatus(done.summary, done, { activeTaskId: 't1' });
    assert.equal(taskLifecycleGuard(done, doneStatus, 'delete').allowed, true);
    const fav = entry({ favorite: true }, { derivedStatus: 'done' });
    const favGuard = taskLifecycleGuard(fav, deriveTaskStatus(fav.summary, fav), 'delete');
    assert.equal(favGuard.allowed, false);
    assert.ok(/protected from deletion/.test(favGuard.reason ?? ''));
    // Favoriting itself is always allowed, even while running.
    const running = entry({}, { derivedStatus: 'running' });
    assert.equal(
      taskLifecycleGuard(running, deriveTaskStatus(running.summary, running), 'favorite').allowed,
      true,
    );
    assert.equal(
      taskLifecycleGuard(done, doneStatus, 'unarchive').allowed,
      true,
    );
  });

  it('rename normalization: blank clears to the derived fallback', () => {
    assert.equal(normalizeRename('  New title '), 'New title');
    assert.equal(normalizeRename('   '), null);
    assert.equal(normalizeRename(''), null);
  });
});
