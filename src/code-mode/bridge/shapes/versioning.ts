// Git/PR/worktree wire types, mirroring
// `src-tauri/src/code/protocol.rs` field-for-field (RP-A2 single
// home) plus the crate DTOs it re-exports.

/** One status row; `index`/`worktree` are literal XY chars. */
export interface GitFileChange {
  path: string;
  origPath: string | null;
  index: string;
  worktree: string;
  kind:
    | 'untracked'
    | 'ignored'
    | 'conflicted'
    | 'renamed'
    | 'copied'
    | 'added'
    | 'deleted'
    | 'typeChanged'
    | 'modified'
    | 'unmodified';
  added: number | null;
  deleted: number | null;
}

/** `code_git_status` summary (binary rows keep added/deleted null). */
export interface GitSummary {
  isRepo: boolean;
  branch: string | null;
  upstream: string | null;
  ahead: number | null;
  behind: number | null;
  detached: boolean;
  changes: GitFileChange[];
  stagedCount: number;
  unstagedCount: number;
  untrackedCount: number;
  conflictedCount: number;
  binaryCount: number;
  /** Null when any change is binary (a total would be invented). */
  addedLines: number | null;
  deletedLines: number | null;
}

/** `code_git_action` request kind (lowercase wire names). */
export type GitActionKind = 'stage' | 'unstage' | 'commit' | 'diff';

/**
 * `code_git_action` request payload. Rust `deny_unknown_fields`
 * applies; optional fields are omitted (skipped) when absent.
 */
export interface GitActionRequest {
  kind: GitActionKind;
  paths?: string[];
  message?: string;
  path?: string;
  staged?: boolean;
}

/** `code_git_action` result (argv executed, never a shell string). */
export interface GitActionResult {
  kind: string;
  success: boolean;
  stdout: string;
  stderr: string;
}

/** Remote URL kind (serde lowercase spellings). */
export type RemoteKind = 'https' | 'sshurl' | 'sshscp';

export interface RemoteRef {
  host: string;
  owner: string;
  repo: string;
  kind: RemoteKind;
  original: string;
}

/** Why PR actions are disabled (camelCase wire spellings). */
export type PrDisabledReason =
  | 'detachedHead'
  | 'noRemote'
  | 'remoteNotGitHub'
  | 'missingHeadSha';

/** Pinned PR context: branch/commit/remote always carried, even if closed. */
export interface PullRequestContext {
  branch: string | null;
  headSha: string | null;
  upstream: string | null;
  remoteName: string | null;
  remote: RemoteRef | null;
  isGithub: boolean;
  baseBranch: string | null;
  canOpen: boolean;
  disabledReason: PrDisabledReason | null;
}

/** `code_open_pull_request` result: the assembled URL that was opened. */
export interface OpenPullRequestResult {
  url: string;
}

export interface PullRequestRow {
  number: number;
  title: string;
  state: string;
  isDraft: boolean;
  headRefName: string;
  baseRefName: string;
  updatedAt: string;
}

export interface CreatePullRequest {
  repository: string;
  branch: string;
  headSha: string;
  baseBranch: string;
  title: string;
  body: string;
  draft: boolean;
}

export interface CreatedPullRequest {
  number: number;
  alreadyOpen: boolean;
}

export interface PullRequestDetails {
  number: number;
  title: string;
  state: string;
  isDraft: boolean;
  body: string;
  author: string | null;
  changedFiles: number;
  additions: number;
  deletions: number;
  reviewDecision: string | null;
  checksSucceeded: number;
  checksFailed: number;
  checksPending: number;
}

/** One worktree porcelain block; locked/prunable carry reason text. */
export interface WorktreeInfo {
  path: string;
  headSha: string | null;
  branch: string | null;
  detached: boolean;
  bare: boolean;
  locked: string | null;
  prunable: string | null;
}

/** `code_switch_worktree` result; `root` is the new current root. */
export interface WorktreeSwitchResult {
  path: string;
  root: string;
}

/**
 * P14 create args (B-U5 leg A; ratified 2026-12-08, host command
 * registered — see `ports/versioning.ts`).
 */
export interface WorktreeCreateRequest {
  root: string;
  name: string;
  branch: string;
  baseRef: string;
}

/** P14 create result. */
export interface WorktreeCreateResult {
  path: string;
  branch: string;
}
