// Pure git / worktree / PR decisions (R-07..R-11, R-14, R-20).
// Display logic only: the host (`code_git_status`, `code_git_action`,
// `code_worktrees`, `code_switch_worktree`, PR context/open) owns the
// state; every mutation here refetches status afterwards (R-16).

import type {
  GitActionKind, GitFileChange, GitSummary, PrDisabledReason, PullRequestContext,
  RemoteRef, WorktreeInfo,
} from '../bridge/shapes/versioning.ts';

/** Binary/untracked-generated rows keep added/deleted null — a named row, never a fake diff (R-14). */
export function isBinaryChange(change: GitFileChange): boolean {
  return change.added === null && change.deleted === null && change.kind !== 'untracked';
}

export interface ChangeFlags {
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  ignored: boolean;
  conflicted: boolean;
  renamed: boolean;
}

export function flagsForChange(change: GitFileChange): ChangeFlags {
  return {
    staged: change.index !== ' ' && change.index !== '?' && change.index !== '!',
    unstaged: change.worktree !== ' ' && change.worktree !== '?',
    untracked: change.index === '?',
    ignored: change.index === '!',
    conflicted: change.kind === 'conflicted',
    renamed: change.kind === 'renamed' || change.origPath !== null,
  };
}

export interface ToggleDecision {
  kind: 'stage' | 'unstage';
  label: 'Stage' | 'Unstage';
  enabled: boolean;
  reason: string;
}

/** Stage/unstage toggle for one status row (R-07). */
export function toggleForChange(change: GitFileChange): ToggleDecision {
  const flags = flagsForChange(change);
  if (flags.ignored) {
    return { kind: 'stage', label: 'Stage', enabled: false, reason: 'Ignored files cannot be staged from here.' };
  }
  if (flags.conflicted) {
    return { kind: 'stage', label: 'Stage', enabled: false, reason: 'Conflicted file — resolve the conflict in git first.' };
  }
  if (flags.staged) return { kind: 'unstage', label: 'Unstage', enabled: true, reason: '' };
  return { kind: 'stage', label: 'Stage', enabled: true, reason: '' };
}

/** Diff is offered per file except on binary/ignored rows (no fake diff, R-14). */
export function diffAvailability(change: GitFileChange): { enabled: boolean; reason: string } {
  if (isBinaryChange(change)) return { enabled: false, reason: 'Binary file — no diff is rendered for it.' };
  if (change.index === '!') return { enabled: false, reason: 'Ignored file — no diff is rendered for it.' };
  return { enabled: true, reason: '' };
}

export interface CommitDecision {
  canCommit: boolean;
  reasons: string[];
  stagedCount: number;
  unstagedCount: number;
}

export interface CommitInputs {
  /** Last refetched `code_git_status`; null/undefined = not loaded yet. */
  summary?: GitSummary | null;
}

/** Commit gates (R-08): MANUAL message only — generation is R-22/F21. */
export function decideCommit(inputs: CommitInputs, message: string): CommitDecision {
  const reasons: string[] = [];
  const summary = inputs.summary ?? null;
  if (summary === null) reasons.push('Git status has not loaded yet — Commit is available once staged files are known.');
  else if (!summary.isRepo) reasons.push('This folder is not a git repository.');
  const stagedCount = summary?.stagedCount ?? 0;
  const unstagedCount = summary?.unstagedCount ?? 0;
  if (summary?.isRepo === true && stagedCount === 0) {
    reasons.push('Nothing is staged — stage at least one file in Git changes before committing.');
  }
  if (message.trim() === '') reasons.push('Write a commit message first (manual input; generation arrives later).');
  return { canCommit: reasons.length === 0, reasons, stagedCount, unstagedCount };
}

/** Short SHA for pinned displays; full SHA stays in `title`. */
export function shortSha(sha: string | null): string {
  if (sha === null || sha === '') return '—';
  return sha.length > 12 ? sha.slice(0, 12) : sha;
}

export function remoteLabel(remote: RemoteRef | null, remoteName: string | null): string {
  if (remote !== null) return `${remote.owner}/${remote.repo} (${remote.host}, ${remote.kind})`;
  return remoteName ?? '—';
}

/** Spoken disabled reason for PR actions (R-11); null when open is allowed. */
export function prDisabledReasonText(
  context: PullRequestContext,
): string | null {
  if (context.canOpen) return null;
  switch (context.disabledReason as PrDisabledReason | null) {
    case 'detachedHead': return 'Detached HEAD — check out a branch before opening a PR.';
    case 'noRemote': return 'No git remote is configured — a PR cannot be opened from here.';
    case 'remoteNotGitHub': return 'The remote is not a GitHub remote — a GitHub PR cannot be opened from here.';
    case 'missingHeadSha': return 'No head commit SHA is available yet — commit first, then open the PR.';
    default: return 'PR actions are unavailable in the current pinned context.';
  }
}

// --- Worktrees (R-09/R-10/R-20) -------------------------------------------

export interface SwitchGuardInputs {
  /** Current root path; the matching row is the current worktree. */
  currentRoot?: string;
  /** A run is active in this workspace (busy guard). */
  runActive?: boolean;
  /** The editor holds unsaved changes (dirty guard). */
  editorDirty?: boolean;
}

export interface SwitchDecision {
  allowed: boolean;
  reason: string;
}

/**
 * Guarded-switch decision (R-09/B5): busy or dirty refuses locally
 * with the reason spoken; the host re-checks `editorDirty` too.
 */
export function decideWorktreeSwitch(
  worktree: WorktreeInfo,
  inputs: SwitchGuardInputs,
): SwitchDecision {
  if (inputs.currentRoot !== undefined && worktree.path === inputs.currentRoot) {
    return { allowed: false, reason: 'Current worktree.' };
  }
  if (worktree.bare) return { allowed: false, reason: 'Bare worktree — there is no checkout to switch into.' };
  if (inputs.runActive === true) {
    return { allowed: false, reason: 'A run is active — switching worktrees mid-run is refused. Stop the run first.' };
  }
  if (inputs.editorDirty === true) {
    return { allowed: false, reason: 'Unsaved editor changes — stage or discard them before switching worktrees.' };
  }
  if (worktree.prunable !== null) {
    return { allowed: false, reason: `This worktree is prunable (${worktree.prunable}) — it is not switched into.` };
  }
  return { allowed: true, reason: '' };
}

/**
 * R-10 creation stays disabled until practices P14 ratifies the
 * contract. The proposed command is named here as pending contract
 * text only — it is unregistered and must never be called from this
 * folder until the ratified host command lands.
 */
export const WORKTREE_CREATE_DISABLED_REASON =
  'Worktree creation is disabled: it waits on the pending P14-ratified contract '
  + '(proposed command code_worktree_create with {root, name, branch, baseRef} → {path, branch}). '
  + 'That command is not registered yet, so no creation form can be offered — '
  + 'creation will be creation-time-only (chosen at task creation, immovable after session start) '
  + 'with a dirty-workspace warning and an explicit named-file setup allowlist.';

/** Chosen cleanup regime (PLAN F8-T4): refuse-removal-while-bound-or-dirty + per-repo cap. */
export const WORKTREE_CLEANUP_TEXT =
  'Cleanup never deletes uncommitted/unpushed work silently: removal is refused while a worktree '
  + 'is bound or dirty (dirty check first). A per-repo cap bounds how many worktrees a repository '
  + 'keeps. Aged-tree sweeping is not used.';

/** Where setup surfaces when creation unblocks (R-20) — creation-time only. */
export const WORKTREE_SETUP_TEXT =
  'When creation unblocks, setup will surface here at creation time only: setup commands from '
  + 'worktrees.json (setup-worktree-unix / setup-worktree-windows / generic) and '
  + '$ROOT_WORKTREE_PATH copies (for example .env). Setup is chosen at task creation and is '
  + 'immovable after the session starts; only an explicit named-file allowlist is copied.';

/** Relative-path build-breakage warning shown when a worktree is chosen (R-20). */
export const WORKTREE_RELATIVE_PATH_WARNING =
  'Warning: a worktree chosen with relative paths can break builds that assume the main '
  + 'checkout layout — verify build paths after switching.';

export type { GitActionKind };
