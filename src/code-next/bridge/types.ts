/**
 * Bridge wire types for Code mode — mirrors the frozen contract in
 * `docs/code-rewrite-p0.md`. Core shapes mirror the old `src/code/types.ts`;
 * command result/payload types are taken from the Rust structs in
 * `src-tauri/src/code/**` and `src-tauri/src/preview/**` (serde field names,
 * camelCase where Rust uses `rename_all = "camelCase"`).
 */

/* ------------------------------------------------------------------ */
/* Files and staged changes (old src/code/types.ts)                    */
/* ------------------------------------------------------------------ */

export interface FileEntry {
  path: string;
  directory: boolean;
  size: number;
}

/** Rust `ChangeView` (`state.rs`) always serializes `conflict`; kept optional
 *  here to mirror the old frontend shape. */
export interface ChangeView {
  id: string;
  revision: number;
  path: string;
  before: string;
  after: string;
  created: boolean;
  applied: boolean;
  conflict?: boolean;
}

export interface EditorTab {
  path: string;
  label: string;
}

/* ------------------------------------------------------------------ */
/* Conversation turns and tool calls (old src/code/types.ts)           */
/* ------------------------------------------------------------------ */

export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface Turn {
  role: string;
  content: string;
  calls?: ToolCall[];
  toolId?: string;
  failed?: boolean;
  trace?: { state: 'failed' | 'skipped' | 'interrupted' | 'succeeded'; durationMs?: number };
}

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
/* Approvals (old src/code/types.ts)                                   */
/* ------------------------------------------------------------------ */

export type ApprovalChoice = 'yes' | 'always' | 'no' | 'skip';

export interface ApprovalRequest {
  call: ToolCall;
  prompt: string;
  detail: string;
  options: string[];
  command?: string;
}

export interface ApprovalAnswer {
  choice: ApprovalChoice;
  reason: string;
}

/* ------------------------------------------------------------------ */
/* Project context (old src/code/types.ts + `context.rs`)              */
/* ------------------------------------------------------------------ */

export interface ProjectSource {
  path: string;
  text: string;
  truncated: boolean;
}

export interface ProjectContext {
  directory: string;
  instructions: ProjectSource[];
  files: ProjectSource[];
  notices: string[];
}

/* ------------------------------------------------------------------ */
/* Saved projects (`projects.rs` `Project`)                            */
/* ------------------------------------------------------------------ */

export interface SavedProject {
  id: string;
  name: string;
  path: string;
}

/* ------------------------------------------------------------------ */
/* File finder and project search                                      */
/* (`file_finder.rs` `FileMatches`, `search.rs` `ProjectMatches`,      */
/*  old `FileFinder.tsx` / `ProjectSearch.tsx` usage)                  */
/* ------------------------------------------------------------------ */

export interface FileMatches {
  paths: string[];
  limited: boolean;
}

export interface ProjectMatch {
  path: string;
  line: number;
  excerpt: string;
}

export interface ProjectMatches {
  hits: ProjectMatch[];
  partialFiles: string[];
  limited: boolean;
}

/** Name used by the old `ProjectSearch.tsx` component for the same payload. */
export type SearchResults = ProjectMatches;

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

/* ------------------------------------------------------------------ */
/* Runs and tool execution                                             */
/* (`execution/mod.rs`, `execution/policy.rs`, old `execution.ts`)     */
/* ------------------------------------------------------------------ */

export interface ExecutionPermissions {
  stageEdits: boolean;
  runChecks: boolean;
}

/** Rust `Permissions` (camelCase) — wire name for the same shape. */
export type Permissions = ExecutionPermissions;

export type AgentMode = 'ask' | 'plan' | 'build';

export interface RunKey {
  id: string;
  taskId: string;
}

/** Rust `BeginRun` (camelCase) fields, sent as the `request` argument. */
export interface BeginRunRequest {
  key: RunKey;
  accountId: string;
  projectRoot: string;
  permissions: ExecutionPermissions;
  mode: AgentMode;
}

/** Rust `Decision` (camelCase): `automatic | once | always | decline`. */
export type ToolDecision = 'automatic' | 'once' | 'always' | 'decline';

export type Decision = ToolDecision;

/** Rust `Prepared` (camelCase). */
export interface Prepared {
  ticket: number;
  needsApproval: boolean;
}

/** Rust `ToolResult` — name used by the old `execution.ts` (`ToolOutcome`). */
export interface ToolOutcome {
  text: string;
  failed: boolean;
  permissions: ExecutionPermissions;
}

export type ToolResult = ToolOutcome;

/** Rust `checks/output.rs` `Stream` (lowercase). */
export type OutputStream = 'stdout' | 'stderr';

/** Rust `CommandOutput` (`checks/output.rs`), sent on the `output` channel. */
export interface CommandOutput {
  stream: OutputStream;
  bytes: number[];
}

/* ------------------------------------------------------------------ */
/* Execution capabilities (`checks/mod.rs`, `checks/catalog.rs`)      */
/* ------------------------------------------------------------------ */

/** Rust `catalog::Check` (kebab-case). */
export type ExecutionCheck =
  | 'go-test'
  | 'go-build'
  | 'cargo-test'
  | 'cargo-check'
  | 'python-tests'
  | 'node-test';

export interface ExecutionCapabilities {
  checks: ExecutionCheck[];
  commands: string[];
  workspaceCommands: boolean;
  directoryCreation?: boolean;
}

/* ------------------------------------------------------------------ */
/* Local model (`crates/local-model`, `local_model/mod.rs`)           */
/* ------------------------------------------------------------------ */

/** Rust `LocalModel` (camelCase `inputTokens`). */
export interface LocalModel {
  id: string;
  inputTokens: number;
}

/** Name used by the old frontend (`context/modelLimits.ts`) for the same payload. */
export type CodingModel = LocalModel;

/** Context fields of a local turn (old `localModel.ts` `LocalContext`). */
export interface LocalContext {
  directory: string;
  paths: string[];
  includeInstructions: boolean;
}

/** Rust `LocalTurnRequest` (camelCase), sent as the `request` argument. */
export interface LocalTurnRequest {
  model: string;
  messages: Turn[];
  directory: string;
  paths: string[];
  includeInstructions: boolean;
}

/* ------------------------------------------------------------------ */
/* Preview (`preview/mod.rs`, `preview/viewport.rs`,                   */
/*  `preview/inspection.rs`)                                           */
/* ------------------------------------------------------------------ */

/** Rust `viewport::Preset` (camelCase). */
export type PreviewViewport = 'phone' | 'tablet' | 'desktop';

/** Name used by the old `useProjectPreview` hook for the same union. */
export type Viewport = PreviewViewport;

/** Rust `PreviewEvent` (internally tagged on `type`, camelCase variants). */
export type PreviewEvent =
  | { type: 'loading' }
  | { type: 'loaded'; address: string }
  | { type: 'title'; text: string }
  | { type: 'viewport'; width: number; height: number }
  | { type: 'blocked' }
  | { type: 'closed' };

/** Rust `PreviewAction` (internally tagged on `type`, camelCase variants). */
export type PreviewAction =
  | { type: 'navigate'; address: string }
  | { type: 'reload' }
  | { type: 'back' }
  | { type: 'forward' }
  | { type: 'viewport'; preset: PreviewViewport }
  | { type: 'focus' };

/** Rust `OpenPreview` (camelCase), sent as the `request` argument. */
export interface OpenPreview {
  id: string;
  accountId: string;
  projectRoot: string;
  address: string;
  viewport: PreviewViewport;
}

export type PreviewOpenRequest = OpenPreview;

/** Rust `inspection::Overflow`. */
export interface PreviewOverflow {
  tag: string;
  left: number;
  right: number;
}

/** Rust `inspection::PageReport` (camelCase). */
export interface PageReport {
  origin: string;
  path: string;
  width: number;
  height: number;
  documentWidth: number;
  documentHeight: number;
  pixelRatio: number;
  scanned: number;
  truncated: boolean;
  overflow: PreviewOverflow[];
  domReadyMs: number | null;
  loadMs: number | null;
}

export type PreviewPageReport = PageReport;
