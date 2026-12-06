/* ------------------------------------------------------------------ */
/* Git (old src/code/types.ts + `git.rs` / `git/actions.rs`)           */
/* ------------------------------------------------------------------ */

export interface GitFile {
  path: string;
  status: string;
  additions: number;
  deletions: number;
  patch: string;
}

export interface GitCommitSnapshot {
  branch: string;
  head: string;
  tree: string;
}

export interface GitSummary {
  branch: string;
  upstream: string;
  additions: number;
  deletions: number;
  files: GitFile[];
  hiddenStagedFiles: number;
  commitSnapshot: GitCommitSnapshot | null;
}

/** Rust `GitScope` (`git/actions.rs`, camelCase): `{ accountId, projectRoot }`. */
export interface GitScope {
  accountId: string;
  projectRoot: string;
}

/** Rust `GitAction` (`git/actions.rs`, internally tagged on `type`). */
export type GitAction =
  | { type: 'stage'; path: string }
  | { type: 'unstage'; path: string }
  | { type: 'commit'; snapshot: GitCommitSnapshot; message: string };

/** Rust `GitResult` (`git/actions.rs`). */
export interface GitResult {
  commit: string | null;
}

/* ------------------------------------------------------------------ */
/* Pull requests (`git/pull_request.rs`)                               */
/* ------------------------------------------------------------------ */

/** Rust `RemoteView` (camelCase). */
export interface GitRemote {
  name: string;
  repository: string;
  pushRepository: string | null;
  defaultBranch: string;
}

export type RemoteView = GitRemote;

/** Rust `PullRequestContext` (camelCase). */
export interface PullRequestContext {
  branch: string;
  commit: string;
  remotes: GitRemote[];
}

/** Rust `PullRequestRequest` (camelCase). */
export interface PullRequestRequest {
  branch: string;
  commit: string;
  baseRemote: string;
  baseBranch: string;
  headRemote: string;
  pushRepository: string;
  baseRepository: string;
}

/** The user-selected subset of `PullRequestRequest` (old `usePullRequest`). */
export interface PullRequestSelection {
  baseRemote: string;
  baseBranch: string;
  headRemote: string;
}

/* ------------------------------------------------------------------ */
/* Worktrees (`worktrees/mod.rs`)                                      */
/* ------------------------------------------------------------------ */

/** Rust `WorktreeScope` (camelCase): `{ accountId, projectRoot }`. */
export interface WorktreeScope {
  accountId: string;
  projectRoot: string;
}

/** Rust `Worktree` (camelCase). */
export interface Worktree {
  path: string;
  branch: string;
  primary: boolean;
  active: boolean;
}

/** Name used by the old `useWorktrees` hook for the same payload. */
export type GitWorktree = Worktree;

/** Rust `WorktreeAction` (internally tagged on `type`). */
export type WorktreeAction =
  | { type: 'create'; name: string }
  | { type: 'open'; path: string };
