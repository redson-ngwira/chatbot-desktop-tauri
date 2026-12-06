/**
 * Bridge wire types for Code mode — mirrors the frozen contract in
 * `docs/code-rewrite-p0.md`. Core shapes mirror the old `src/code/types.ts`;
 * command result/payload types are taken from the Rust structs in
 * `src-tauri/src/code/**` and `src-tauri/src/preview/**` (serde field names,
 * camelCase where Rust uses `rename_all = "camelCase"`).
 */

export type {
  FileEntry,
  ChangeView,
  EditorTab,
  ProjectSource,
  ProjectContext,
  SavedProject,
  FileMatches,
  ProjectMatch,
  ProjectMatches,
  SearchResults,
} from './types-files';
export type {
  GitFile,
  GitCommitSnapshot,
  GitSummary,
  GitScope,
  GitAction,
  GitResult,
  GitRemote,
  RemoteView,
  PullRequestContext,
  PullRequestRequest,
  PullRequestSelection,
  WorktreeScope,
  Worktree,
  GitWorktree,
  WorktreeAction,
} from './types-git';
export type {
  ExecutionPermissions,
  Permissions,
  AgentMode,
  RunKey,
  BeginRunRequest,
  ToolDecision,
  Decision,
  Prepared,
  ToolOutcome,
  ToolResult,
  OutputStream,
  CommandOutput,
  ExecutionCheck,
  ExecutionCapabilities,
} from './types-execution';
export type {
  PreviewViewport,
  Viewport,
  PreviewEvent,
  PreviewAction,
  OpenPreview,
  PreviewOpenRequest,
  PreviewOverflow,
  PageReport,
  PreviewPageReport,
} from './types-preview';
export type {
  ToolCall,
  Turn,
  ApprovalChoice,
  ApprovalRequest,
  ApprovalAnswer,
  LocalModel,
  CodingModel,
  LocalContext,
  LocalTurnRequest,
} from './types-session';
