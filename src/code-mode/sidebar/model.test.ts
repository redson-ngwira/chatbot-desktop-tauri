import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SessionItem } from '../app/data.ts';
import {
  buildSidebarModel, filterSessions, groupSessionsByRepo, nextRootAfterForget, pinnedSessions,
  repoLeaf, repoSessions, userInitials,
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

describe('nextRootAfterForget', () => {
  const remaining = [{ path: '/work/b', name: 'b' }, { path: '/work/c', name: 'c' }];

  it('keeps the current root when a different project is forgotten', () => {
    assert.equal(nextRootAfterForget(remaining, '/work/b', '/work/a'), '/work/a');
    assert.equal(nextRootAfterForget(remaining, '/work/b', null), null);
  });

  it('falls to the most-recent remaining project when current is forgotten', () => {
    assert.equal(nextRootAfterForget(remaining, '/work/a', '/work/a'), '/work/b');
  });

  it('clears the root when no projects remain', () => {
    assert.equal(nextRootAfterForget([], '/work/a', '/work/a'), null);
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

describe('groupSessionsByRepo (folder binding)', () => {
  const projects = [
    { path: '/work/cke', name: 'cke' },
    { path: '/work/nsx', name: 'nsx' },
    { path: '/work/empty', name: 'empty' },
  ];
  const sessions: SessionItem[] = [
    { id: 'pin-a', title: 'Pinned in cke', updatedLabel: '1m', pinned: true, root: '/work/cke' },
    { id: 'a1', title: 'Cke chat one', updatedLabel: '2m', root: '/work/cke' },
    { id: 'b1', title: 'Nsx chat', updatedLabel: '3m', root: '/work/nsx/' },
    { id: 'ghost', title: 'Forgotten folder chat', updatedLabel: '4m', root: '/old/moved-repo' },
    { id: 'legacy', title: 'Legacy rootless', updatedLabel: '5m' },
    { id: 'a2', title: 'Cke chat two', updatedLabel: '6m', root: '/work/cke' },
  ];

  it('files each session under its own folder, never the selected one', () => {
    const grouped = groupSessionsByRepo(sessions, projects);
    assert.deepEqual(grouped.pinned.map((s) => s.id), ['pin-a']);
    assert.deepEqual(
      grouped.groups.map((g) => [g.path, g.name, g.remembered, g.sessions.map((s) => s.id)]),
      [
        ['/work/cke', 'cke', true, ['a1', 'a2']],
        ['/work/nsx', 'nsx', true, ['b1']],
        ['/work/empty', 'empty', true, []],
        ['/old/moved-repo', 'moved-repo', false, ['ghost']],
      ],
    );
    assert.deepEqual(grouped.noRepo.map((s) => s.id), ['legacy']);
  });

  it('keeps an empty remembered repo as a (empty) group', () => {
    const grouped = groupSessionsByRepo([], projects);
    assert.equal(grouped.groups.length, 3);
    assert.ok(grouped.groups.every((g) => g.sessions.length === 0));
    assert.deepEqual(grouped.noRepo, []);
  });

  it('rootless sessions stay rootless with no projects; roots synthesise rows', () => {
    const grouped = groupSessionsByRepo(
      [
        { id: 'x', title: 'X', updatedLabel: '1m', root: '/somewhere/deep/repo' },
        { id: 'y', title: 'Y', updatedLabel: '1m' },
        { id: 'z', title: 'Z', updatedLabel: '1m', root: '   ' },
      ],
      [],
    );
    assert.deepEqual(grouped.groups.map((g) => [g.name, g.remembered]), [['repo', false]]);
    assert.deepEqual(grouped.noRepo.map((s) => s.id), ['y', 'z']);
  });

  it('repoLeaf takes the last path segment', () => {
    assert.equal(repoLeaf('/a/b/cke'), 'cke');
    assert.equal(repoLeaf('/a/b/cke/'), 'cke');
    assert.equal(repoLeaf('C:\\work\\nsx'), 'nsx');
    assert.equal(repoLeaf('/'), '/');
  });
});
