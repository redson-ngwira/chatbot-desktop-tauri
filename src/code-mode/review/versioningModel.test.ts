// Pure git/worktree/PR decision fixtures (R-07..R-11, R-14, R-20):
// commit gates (dirty-first), stage toggles, binary rows, PR
// disabled reasons, guarded worktree switch, cleanup/creation text.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { GitFileChange, GitSummary, PullRequestContext, WorktreeInfo } from '../bridge/shapes/versioning.ts';
import {
  WORKTREE_CLEANUP_TEXT, WORKTREE_CREATE_DISABLED_REASON,
  WORKTREE_RELATIVE_PATH_WARNING, WORKTREE_SETUP_TEXT,
  decideCommit, decideWorktreeSwitch, diffAvailability, flagsForChange,
  isBinaryChange, prDisabledReasonText, shortSha, toggleForChange,
} from './versioningModel.ts';

function change(partial: Partial<GitFileChange>): GitFileChange {
  return {
    path: 'src/a.ts', origPath: null, index: ' ', worktree: 'M',
    kind: 'modified', added: 1, deleted: 1, ...partial,
  };
}

function summary(partial: Partial<GitSummary>): GitSummary {
  return {
    isRepo: true, branch: 'main', upstream: null, ahead: null, behind: null,
    detached: false, changes: [], stagedCount: 0, unstagedCount: 0,
    untrackedCount: 0, conflictedCount: 0, binaryCount: 0,
    addedLines: 0, deletedLines: 0, ...partial,
  };
}

describe('commit gates (R-08)', () => {
  it('refuses with a reason when nothing is staged or the message is empty', () => {
    const nothing = decideCommit({ summary: summary({ stagedCount: 0 }) }, 'msg');
    assert.equal(nothing.canCommit, false);
    assert.ok(nothing.reasons.some((r) => r.includes('Nothing is staged')));
    const empty = decideCommit({ summary: summary({ stagedCount: 2 }) }, '  ');
    assert.equal(empty.canCommit, false);
    assert.ok(empty.reasons.some((r) => r.includes('commit message')));
  });

  it('allows a manual message with staged files; unstaged files are reported, not committed', () => {
    const decision = decideCommit(
      { summary: summary({ stagedCount: 1, unstagedCount: 3 }) },
      'feat: thing',
    );
    assert.equal(decision.canCommit, true);
    assert.equal(decision.unstagedCount, 3);
  });

  it('names not-loaded and not-a-repo states instead of inventing counts', () => {
    assert.equal(decideCommit({ summary: null }, 'x').canCommit, false);
    const notRepo = decideCommit({ summary: summary({ isRepo: false, stagedCount: 5 }) }, 'x');
    assert.equal(notRepo.canCommit, false);
    assert.ok(notRepo.reasons.some((r) => r.includes('not a git repository')));
  });
});

describe('stage toggles + binary rows (R-07/R-14)', () => {
  it('stages unstaged/untracked, unstages staged, refuses ignored/conflicted with reasons', () => {
    assert.equal(toggleForChange(change({ index: ' ', worktree: 'M' })).kind, 'stage');
    assert.equal(toggleForChange(change({ index: '?', worktree: '?', kind: 'untracked' })).kind, 'stage');
    assert.equal(toggleForChange(change({ index: 'M', worktree: ' ' })).kind, 'unstage');
    const ignored = toggleForChange(change({ index: '!', worktree: ' ', kind: 'ignored' }));
    assert.equal(ignored.enabled, false);
    assert.ok(/Ignored/.test(ignored.reason));
    const conflicted = toggleForChange(change({ index: 'U', worktree: 'U', kind: 'conflicted' }));
    assert.equal(conflicted.enabled, false);
    assert.ok(/conflict/i.test(conflicted.reason));
  });

  it('binary rows (null stats) get no fake diff; renamed rows carry origin', () => {
    const binary = change({ path: 'assets/logo.png', kind: 'modified', added: null, deleted: null });
    assert.equal(isBinaryChange(binary), true);
    assert.equal(diffAvailability(binary).enabled, false);
    const renamed = change({ path: 'b.ts', origPath: 'a.ts', kind: 'renamed', index: 'R' });
    assert.equal(flagsForChange(renamed).renamed, true);
    assert.equal(flagsForChange(renamed).staged, true);
  });
});

describe('PR pinned context (R-11)', () => {
  function ctx(partial: Partial<PullRequestContext>): PullRequestContext {
    return {
      branch: 'feat/x', headSha: 'abc123def4567890', upstream: 'origin/feat/x',
      remoteName: 'origin', remote: null, isGithub: true, baseBranch: 'main',
      canOpen: true, disabledReason: null, ...partial,
    };
  }

  it('explains each disabled reason and stays silent when open is allowed', () => {
    assert.equal(prDisabledReasonText(ctx({})), null);
    assert.ok(/Detached/.test(prDisabledReasonText(ctx({ canOpen: false, disabledReason: 'detachedHead' })) ?? ''));
    assert.ok(/remote/i.test(prDisabledReasonText(ctx({ canOpen: false, disabledReason: 'noRemote' })) ?? ''));
    assert.ok(/GitHub/.test(prDisabledReasonText(ctx({ canOpen: false, disabledReason: 'remoteNotGitHub' })) ?? ''));
    assert.ok(/SHA/.test(prDisabledReasonText(ctx({ canOpen: false, disabledReason: 'missingHeadSha' })) ?? ''));
  });

  it('shortens SHAs for pins but keeps a value for every pin slot', () => {
    assert.equal(shortSha('abc123def4567890'), 'abc123def456');
    assert.equal(shortSha(null), '—');
  });
});

describe('worktree guard + regime text (R-09/R-10/R-20)', () => {
  function wt(partial: Partial<WorktreeInfo>): WorktreeInfo {
    return {
      path: '/repo-wt', headSha: 'abc123', branch: 'feat', detached: false,
      bare: false, locked: null, prunable: null, ...partial,
    };
  }

  it('refuses switch while a run is active or the editor is dirty, naming the blocker', () => {
    assert.equal(decideWorktreeSwitch(wt({}), { currentRoot: '/repo' }).allowed, true);
    const busy = decideWorktreeSwitch(wt({}), { currentRoot: '/repo', runActive: true });
    assert.equal(busy.allowed, false);
    assert.ok(/run is active/i.test(busy.reason));
    const dirty = decideWorktreeSwitch(wt({}), { currentRoot: '/repo', editorDirty: true });
    assert.equal(dirty.allowed, false);
    assert.ok(/Unsaved/.test(dirty.reason));
  });

  it('marks the current worktree and refuses bare/prunable targets', () => {
    assert.ok(/Current/.test(decideWorktreeSwitch(wt({ path: '/repo' }), { currentRoot: '/repo' }).reason));
    assert.equal(decideWorktreeSwitch(wt({ bare: true }), { currentRoot: '/repo' }).allowed, false);
    assert.equal(decideWorktreeSwitch(wt({ prunable: 'gone' }), { currentRoot: '/repo' }).allowed, false);
  });

  it('states the chosen cleanup regime, P14-blocked creation, setup surface, and relative-path warning', () => {
    assert.ok(/refused while a worktree is bound or dirty/.test(WORKTREE_CLEANUP_TEXT));
    assert.ok(/dirty check first/.test(WORKTREE_CLEANUP_TEXT));
    assert.ok(/code_worktree_create/.test(WORKTREE_CREATE_DISABLED_REASON));
    assert.ok(/P14/.test(WORKTREE_CREATE_DISABLED_REASON));
    assert.ok(/creation-time-only/.test(WORKTREE_CREATE_DISABLED_REASON));
    assert.ok(/worktrees\.json/.test(WORKTREE_SETUP_TEXT));
    assert.ok(/\$ROOT_WORKTREE_PATH/.test(WORKTREE_SETUP_TEXT));
    assert.ok(/relative paths can break builds/.test(WORKTREE_RELATIVE_PATH_WARNING));
  });
});
