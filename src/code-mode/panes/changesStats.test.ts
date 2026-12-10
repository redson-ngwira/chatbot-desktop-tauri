// Pure Changes-pane stats: journal totals from hunk lines, git-status
// totals (null when binary/unavailable — never invented), typed
// badges, record-kind New flags, batch-selection helpers, scope
// availability, and the projectScope git loader over a fake invoker.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  availableChangesScopes, deriveChangesPane, diffCountLabels, fileExtension, fileTypeBadge, filesForPaths,
  formatDiffCounts, gitChangeIsNew, gitChangeRows, gitCountLabel, hunksForPaths,
  resolveChangesScope, selectedPathsAmong, togglePathSelection, totalsFromFiles,
  totalsFromGitSummary, withRecordNewFlags,
} from './changesStats.ts';
import { loadProjectGitStatus, resetProjectRootCache } from './projectScope.ts';
import type { ChangeFile } from './paneModel.ts';
import type { GitSummary } from '../bridge/shapes/versioning.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';

const file = (path: string, kinds: string[]): ChangeFile => ({
  path,
  hunks: [{
    id: `h:${path}`,
    header: '',
    lines: kinds.map((kind, i) => ({
      kind: kind as ChangeFile['hunks'][number]['lines'][number]['kind'],
      text: `l${i}`,
      ...(kind === 'del' ? { oldNo: i + 1 } : { newNo: i + 1 }),
    })),
  }],
});

const FILES: ChangeFile[] = [
  file('src/app.ts', ['ctx', 'del', 'add', 'add']),
  file('src/new.css', ['add', 'add', 'add']),
  file('src/gone.py', ['del', 'del']),
];

describe('totalsFromFiles (journal header totals)', () => {
  it('sums +/− from hunk lines across files, ignoring ctx', () => {
    assert.deepEqual(totalsFromFiles(FILES), { added: 5, removed: 3, files: 3, hunks: 3 });
  });

  it('counts multiple hunks per file', () => {
    const multi: ChangeFile[] = [{
      path: 'a.ts',
      hunks: [
        { id: 'h1', header: '', lines: [{ kind: 'add', text: 'x', newNo: 1 }] },
        { id: 'h2', header: '', lines: [{ kind: 'del', text: 'y', oldNo: 1 }, { kind: 'ctx', text: 'z', oldNo: 2, newNo: 2 }] },
      ],
    }];
    assert.deepEqual(totalsFromFiles(multi), { added: 1, removed: 1, files: 1, hunks: 2 });
  });

  it('empty list totals to zero', () => {
    assert.deepEqual(totalsFromFiles([]), { added: 0, removed: 0, files: 0, hunks: 0 });
  });

  it('formats +N / −N labels with a real minus sign', () => {
    assert.deepEqual(diffCountLabels(9473, 2832), { addedLabel: '+9473', removedLabel: '−2832' });
    assert.equal(formatDiffCounts(1556, 77), '+1556 −77');
    assert.equal(formatDiffCounts(0, 0), '+0 −0');
  });
});

describe('totalsFromGitSummary (Uncommitted line)', () => {
  const summary = (over: Partial<GitSummary> = {}): GitSummary => ({
    isRepo: true, branch: 'main', upstream: null, ahead: 0, behind: 0, detached: false,
    changes: [
      { path: 'a.ts', origPath: null, index: 'M', worktree: 'M', kind: 'modified', added: 3, deleted: 1 },
      { path: 'b.css', origPath: null, index: '?', worktree: '?', kind: 'untracked', added: 76, deleted: 0 },
    ],
    stagedCount: 0, unstagedCount: 2, untrackedCount: 1, conflictedCount: 0, binaryCount: 0,
    addedLines: 79, deletedLines: 1,
    ...over,
  });

  it('uses the host addedLines/deletedLines + change count', () => {
    assert.deepEqual(totalsFromGitSummary(summary()), { added: 79, removed: 1, files: 2, hunks: 2 });
  });

  it('is null (line omitted) when binary makes host totals null', () => {
    assert.equal(totalsFromGitSummary(summary({ addedLines: null, deletedLines: null })), null);
    assert.equal(totalsFromGitSummary(summary({ addedLines: null })), null);
    assert.equal(totalsFromGitSummary(summary({ deletedLines: null })), null);
  });

  it('is null outside a repo or when the summary is missing', () => {
    assert.equal(totalsFromGitSummary(summary({ isRepo: false })), null);
    assert.equal(totalsFromGitSummary(null), null);
    assert.equal(totalsFromGitSummary(undefined), null);
  });

  it('keeps per-row counts nullable and flags untracked/added as New', () => {
    const rows = gitChangeRows(summary({
      changes: [
        { path: 'img.png', origPath: null, index: 'M', worktree: 'M', kind: 'modified', added: null, deleted: null },
        { path: 'new.ts', origPath: null, index: 'A', worktree: ' ', kind: 'added', added: 12, deleted: 0 },
        { path: 'raw.md', origPath: null, index: '?', worktree: '?', kind: 'untracked', added: null, deleted: null },
      ],
    }));
    assert.deepEqual(rows.map((r) => [r.added, r.deleted]), [[null, null], [12, 0], [null, null]]);
    assert.deepEqual(rows.map(gitChangeIsNew), [false, true, true]);
    assert.equal(gitCountLabel(null), '—');
    assert.equal(gitCountLabel(0), '0');
    assert.deepEqual(gitChangeRows(null), []);
  });
});

describe('scope availability (real two-option switch only)', () => {
  const totals = { added: 1, removed: 2, files: 1, hunks: 1 };

  it('both sources -> agent + uncommitted; journal-only -> agent', () => {
    assert.deepEqual(availableChangesScopes(true, totals), ['agent', 'uncommitted']);
    assert.deepEqual(availableChangesScopes(true, null), ['agent']);
  });

  it('git-only -> uncommitted; neither -> empty', () => {
    assert.deepEqual(availableChangesScopes(false, totals), ['uncommitted']);
    assert.deepEqual(availableChangesScopes(false, null), []);
  });

  it('resolves a requested scope only when it is available', () => {
    assert.equal(resolveChangesScope('uncommitted', ['agent', 'uncommitted']), 'uncommitted');
    assert.equal(resolveChangesScope('uncommitted', ['agent']), 'agent');
    assert.equal(resolveChangesScope('agent', ['uncommitted']), 'uncommitted');
    assert.equal(resolveChangesScope('agent', []), 'agent');
  });
});

describe('fileTypeBadge (typed badges)', () => {
  it('maps the screenshot family: TS blue, JS orange, # pink, tsx teal', () => {
    assert.deepEqual(fileTypeBadge('src/app.ts'), { label: 'TS', kind: 'ts', color: '#3178c6', title: 'TypeScript file' });
    assert.deepEqual(fileTypeBadge('src/app.tsx'), { label: '<>', kind: 'tsx', color: '#0f766e', title: 'TSX file' });
    assert.deepEqual(fileTypeBadge('src/app.js'), { label: 'JS', kind: 'js', color: '#e8590c', title: 'JavaScript file' });
    assert.equal(fileTypeBadge('src/styles.css').label, '#');
    assert.equal(fileTypeBadge('src/styles.css').color, '#db2777');
    assert.equal(fileTypeBadge('README.md').label, '#');
    assert.equal(fileTypeBadge('README.md').color, '#db2777');
  });

  it('covers jsx/html/py/rs/json/yaml + declaration and module variants', () => {
    assert.equal(fileTypeBadge('a.jsx').kind, 'tsx');
    assert.equal(fileTypeBadge('a.d.ts').kind, 'ts'); assert.equal(fileTypeBadge('a.mts').kind, 'ts');
    assert.equal(fileTypeBadge('a.mjs').kind, 'js');
    assert.deepEqual(fileTypeBadge('index.html'), { label: '<>', kind: 'html', color: '#2563eb', title: 'HTML/XML file' });
    assert.equal(fileTypeBadge('x.py').label, 'PY'); assert.equal(fileTypeBadge('x.rs').label, 'RS');
    assert.equal(fileTypeBadge('x.json').label, '{}'); assert.equal(fileTypeBadge('x.yaml').label, 'YAML');
    assert.equal(fileTypeBadge('x.yml').kind, 'yaml');
  });

  it('extension extraction: case-insensitive, dotfiles/trailing dots have none', () => {
    assert.equal(fileExtension('SRC/APP.TS'), 'ts'); assert.equal(fileExtension('a.test.ts'), 'ts');
    assert.equal(fileExtension('.gitignore'), ''); assert.equal(fileExtension('Makefile'), '');
    assert.equal(fileExtension('trailing.'), '');
    assert.equal(fileTypeBadge('SRC/APP.TS').kind, 'ts');
  });

  it('unknown extensions fall back to a grey truncated label', () => {
    assert.deepEqual(fileTypeBadge('notes.txt'), { label: 'TXT', kind: 'generic', color: '#737373', title: 'txt file' });
    assert.equal(fileTypeBadge('Dockerfile').label, '•');
    assert.equal(fileTypeBadge('archive.tar.gz').label, 'GZ');
  });
});

describe('withRecordNewFlags (RecordView.kind create)', () => {
  it('marks create records New, leaves edit/delete alone, keeps identity otherwise', () => {
    const out = withRecordNewFlags(FILES, [
      { id: 'e1', path: 'src/app.ts', kind: 'edit', phase: 'proposed', revision: 1, before: 'a', after: 'b' },
      { id: 'e2', path: 'src/gone.py', kind: 'create', phase: 'proposed', revision: 0, before: null, after: 'x' },
      { id: 'e3', path: 'missing.ts', kind: 'create', phase: 'proposed', revision: 0, before: null, after: 'x' },
    ]);
    assert.equal(out[0]?.isNew, undefined); assert.equal(out[1]?.isNew, undefined);
    assert.equal(out[2]?.isNew, true);
    assert.equal(out[0], FILES[0]);
  });

  it('does not double-mark files already New from the ChangeView', () => {
    const already: ChangeFile[] = [{ ...FILES[1] as ChangeFile, isNew: true }];
    const out = withRecordNewFlags(already, [
      { id: 'e', path: 'src/new.css', kind: 'create', phase: 'applied', revision: 2, before: null, after: 'x' },
    ]);
    assert.equal(out[0], already[0]);
  });
});

describe('batch selection helpers', () => {
  it('toggle adds then removes a path', () => {
    assert.deepEqual(togglePathSelection([], 'a.ts'), ['a.ts']);
    assert.deepEqual(togglePathSelection(['a.ts', 'b.ts'], 'a.ts'), ['b.ts']);
    assert.deepEqual(togglePathSelection(['a.ts'], 'b.ts'), ['a.ts', 'b.ts']);
  });

  it('selectedPathsAmong drops stale paths and keeps file order/deduped', () => {
    assert.deepEqual(
      selectedPathsAmong(FILES, ['src/gone.py', 'src/app.ts', 'stale.ts', 'src/app.ts']),
      ['src/app.ts', 'src/gone.py'],
    );
    assert.deepEqual(selectedPathsAmong(FILES, []), []);
  });

  it('filesForPaths / hunksForPaths scope to the selected files', () => {
    assert.deepEqual(filesForPaths(FILES, ['src/new.css']).map((f) => f.path), ['src/new.css']);
    assert.deepEqual(
      hunksForPaths(FILES, ['src/app.ts', 'src/gone.py']).map((h) => h.id),
      ['h:src/app.ts', 'h:src/gone.py'],
    );
    assert.deepEqual(hunksForPaths(FILES, []), []);
  });
});

describe('deriveChangesPane', () => {
  const git = (addedLines: number | null): GitSummary => ({
    isRepo: true, branch: 'main', upstream: null, ahead: null, behind: null, detached: false,
    changes: [{ path: 'src/app.ts', origPath: null, index: 'M', worktree: 'M', kind: 'modified', added: 1, deleted: 1 }],
    stagedCount: 0, unstagedCount: 1, untrackedCount: 0, conflictedCount: 0, binaryCount: 0,
    addedLines, deletedLines: addedLines == null ? null : 9,
  });

  it('journal-only: agent scope, journal totals, selection scopes pending/staging', () => {
    const d = deriveChangesPane({
      files: FILES, decisions: { 'h:src/app.ts': 'accepted' },
      selectedPaths: ['src/app.ts', 'stale.ts'], scopePref: 'uncommitted', gitSummary: null,
    });
    assert.equal(d.scope, 'agent');
    assert.equal(d.gitTotals, null);
    assert.deepEqual(d.journalTotals, { added: 5, removed: 3, files: 3, hunks: 3 });
    assert.deepEqual(d.primaryTotals, d.journalTotals);
    assert.deepEqual(d.selectedEffective, ['src/app.ts']);
    assert.deepEqual(d.pending.map((h) => h.id), []);
    assert.equal(d.reviewed, 1);
    assert.deepEqual(d.stageFiles.map((f) => f.path), ['src/app.ts']);
  });

  it('both sources + uncommitted pref: git totals become primary', () => {
    const d = deriveChangesPane({
      files: FILES, decisions: {}, selectedPaths: [], scopePref: 'uncommitted', gitSummary: git(40),
    });
    assert.deepEqual(d.availableScopes, ['agent', 'uncommitted']);
    assert.equal(d.scope, 'uncommitted');
    assert.deepEqual(d.primaryTotals, { added: 40, removed: 9, files: 1, hunks: 1 });
    assert.equal(d.pending.length, 3);
    assert.equal(d.stageFiles.length, 3);
  });

  it('binary git totals (null) keep agent scope even when uncommitted preferred', () => {
    const d = deriveChangesPane({
      files: FILES, decisions: {}, selectedPaths: [], scopePref: 'uncommitted', gitSummary: git(null),
    });
    assert.equal(d.scope, 'agent');
    assert.equal(d.gitTotals, null);
  });
});

describe('loadProjectGitStatus (fake invoker)', () => {
  interface Call { command: string; args?: Record<string, unknown> }

  function fakeGitInvoke(calls: Call[], fail = false): BridgeInvoke {
    return async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
      calls.push({ command, args });
      if (command === 'agent_current_dir') return '/tmp/proj' as T;
      if (command === 'code_git_status') {
        if (fail) throw new Error('not a git repository');
        return {
          isRepo: true, branch: 'main', upstream: null, ahead: null, behind: null, detached: false,
          changes: [
            { path: 'a.ts', origPath: null, index: 'M', worktree: 'M', kind: 'modified', added: 3, deleted: 1 },
          ],
          stagedCount: 1, unstagedCount: 0, untrackedCount: 0, conflictedCount: 0, binaryCount: 0,
          addedLines: 3, deletedLines: 1,
        } as T;
      }
      return {} as T;
    };
  }

  it('resolves the cached root then calls code_git_status with it', async () => {
    resetProjectRootCache();
    const calls: Call[] = [];
    const summary = await loadProjectGitStatus(fakeGitInvoke(calls));
    assert.deepEqual(calls.map((c) => c.command), ['agent_current_dir', 'code_git_status']);
    assert.deepEqual(calls[1]?.args, { root: '/tmp/proj' });
    assert.equal(summary.isRepo, true);
    assert.deepEqual(totalsFromGitSummary(summary), { added: 3, removed: 1, files: 1, hunks: 1 });
  });

  it('rejects when git status fails so the pane can omit the line', async () => {
    resetProjectRootCache();
    const calls: Call[] = [];
    let message = '';
    try {
      await loadProjectGitStatus(fakeGitInvoke(calls, true));
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'not a git repository');
  });
});
