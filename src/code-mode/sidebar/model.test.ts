import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SessionItem } from '../app/data.ts';
import {
  buildSidebarModel, filterSessions, pinnedSessions, repoSessions, userInitials,
} from './model.ts';

const SESSIONS: SessionItem[] = [
  { id: 'a', title: 'General chat', updatedLabel: '1m', status: 'running' },
  { id: 'b', title: 'Fix pytest imports', updatedLabel: '12m', status: 'done' },
];

describe('buildSidebarModel', () => {
  it('shows the repo row for a folder name and keeps the No Repo bucket', () => {
    assert.deepEqual(buildSidebarModel('nsx'), {
      folderLabel: 'nsx',
      showRepoRow: true,
      showNoRepoRow: true,
    });
  });

  it('trims the folder name', () => {
    assert.equal(buildSidebarModel('  nsx  ').folderLabel, 'nsx');
  });

  it('falls back to No Repo only for empty/whitespace folder names', () => {
    for (const empty of ['', '   ']) {
      const model = buildSidebarModel(empty);
      assert.equal(model.folderLabel, null);
      assert.equal(model.showRepoRow, false);
      assert.equal(model.showNoRepoRow, true);
    }
  });
});

describe('userInitials', () => {
  it('takes the first letters of the first two words', () => {
    assert.equal(userInitials('tipeze ndalama3'), 'TN');
    assert.equal(userInitials('Ada Lovelace Byron'), 'AL');
  });

  it('handles single words and empty names', () => {
    assert.equal(userInitials('vincent'), 'V');
    assert.equal(userInitials('  '), '?');
  });
});

describe('filterSessions', () => {
  it('returns everything for a blank query', () => {
    assert.equal(filterSessions(SESSIONS, '  ').length, 2);
  });

  it('matches titles case-insensitively', () => {
    const hits = filterSessions(SESSIONS, 'PYTEST');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].id, 'b');
  });

  it('returns nothing when nothing matches', () => {
    assert.deepEqual(filterSessions(SESSIONS, 'zzz'), []);
  });
});

describe('pinned / repo session split', () => {
  const mixed: SessionItem[] = [
    { id: 'p', title: 'Pinned chat', updatedLabel: '1m', pinned: true },
    { id: 'r', title: 'Repo chat', updatedLabel: '2m' },
    { id: 'u', title: 'Unpinned chat', updatedLabel: '3m', pinned: false },
  ];

  it('pinned holds only pinned sessions; repo holds the rest', () => {
    assert.deepEqual(pinnedSessions(mixed).map((s) => s.id), ['p']);
    assert.deepEqual(repoSessions(mixed).map((s) => s.id), ['r', 'u']);
  });
});
