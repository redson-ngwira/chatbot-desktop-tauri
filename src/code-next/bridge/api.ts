/**
 * Typed Tauri bridge for Code mode — one wrapper per frozen command in
 * `docs/code-rewrite-p0.md` (34 commands). Command names and argument
 * shapes (camelCase payloads) match the Rust signatures in
 * `src-tauri/src/code/**` and `src-tauri/src/preview/**` exactly, as
 * verified against the old invoke call sites in `src/code/**`.
 */
import { invoke } from '@tauri-apps/api/core';
import type { Channel } from '@tauri-apps/api/core';
import type {
  AgentMode,
  ApprovalRequest,
  ChangeView,
  CommandOutput,
  ExecutionCapabilities,
  ExecutionPermissions,
  FileEntry,
  FileMatches,
  GitAction,
  GitResult,
  GitScope,
  GitSummary,
  LocalModel,
  LocalTurnRequest,
  OpenPreview,
  PageReport,
  PreviewAction,
  PreviewEvent,
  ProjectContext,
  ProjectMatches,
  PullRequestContext,
  PullRequestRequest,
  Prepared,
  RunKey,
  SavedProject,
  ToolCall,
  ToolDecision,
  ToolOutcome,
  Turn,
  Worktree,
  WorktreeAction,
  WorktreeScope,
} from './types';

/* ------------------------------------------------------------------ */
/* Approvals — ported fresh from old `src/code/api.ts` logic           */
/* ------------------------------------------------------------------ */

function approvalOptions(always: string) {
  return ['Yes, once', always, 'No, and tell the agent why', 'Skip'];
}

function argument(call: ToolCall, field: string): string {
  try {
    const value = JSON.parse(call.arguments) as Record<string, unknown>;
    const fieldValue = value?.[field];
    return typeof fieldValue === 'string' || typeof fieldValue === 'boolean'
      ? String(fieldValue)
      : '';
  } catch {
    return '';
  }
}

export function buildApproval(call: ToolCall): ApprovalRequest {
  if (call.name === 'run_project_command') {
    const request = JSON.parse(call.arguments) as { program: string; args: string[] };
    const directory = argument(call, 'directory') || 'project root';
    const includeProposals = argument(call, 'includeProposals') === 'true';
    return {
      call,
      prompt: `Run ${request.program} in ${directory}?`,
      command: JSON.stringify([request.program, ...request.args], null, 2),
      detail: includeProposals
        ? 'Run offline in a writable project copy with proposals from this task. The copy is discarded afterwards.'
        : 'Run offline in a writable copy of the working files. The copy is discarded afterwards.',
      options: approvalOptions('Allow isolated commands and checks for this task'),
    };
  }
  if (call.name === 'run_project_check') {
    const check = argument(call, 'check');
    const directory = argument(call, 'directory') || 'project root';
    const includeProposals = argument(call, 'includeProposals') === 'true';
    return {
      call,
      prompt: `Run ${check} in ${directory}?`,
      detail: includeProposals
        ? 'Run offline against a temporary copy with proposals from this task.'
        : 'Run offline against a temporary copy of the working files.',
      options: approvalOptions('Allow isolated commands and checks for this task'),
    };
  }
  if (call.name === 'create_directory') {
    return {
      call,
      prompt: `Create folder ${argument(call, 'path')}?`,
      detail: 'This creates an empty folder in the open project.',
      options: ['Create folder', 'Decline with feedback', 'Skip'],
    };
  }
  const path = argument(call, 'path') || argument(call, 'query') || 'this file';
  const prompts: Record<string, string> = {
    write_file: `Stage a write to ${path}?`,
    edit_file: `Stage an edit to ${path}?`,
  };
  const details: Record<string, string> = {
    write_file: 'The file will be staged for your review before it is written.',
    edit_file: 'The change will be staged as a diff before it is written.',
  };
  return {
    call,
    prompt: prompts[call.name] ?? `Allow ${call.name}?`,
    detail: details[call.name] ?? call.arguments,
    options: approvalOptions('Allow staging edits for this task'),
  };
}

/* ------------------------------------------------------------------ */
/* Staged changes (`changes.rs`)                                       */
/* ------------------------------------------------------------------ */

export interface StageDocumentInput {
  path: string;
  original: string;
  content: string;
}

/** `code_stage_document` → `ChangeView` */
export function stageDocument(input: StageDocumentInput): Promise<ChangeView> {
  const { path, original, content } = input;
  return invoke<ChangeView>('code_stage_document', { path, original, content });
}

/** `code_changes` → `ChangeView[]` */
export function listChanges(): Promise<ChangeView[]> {
  return invoke<ChangeView[]>('code_changes');
}

export interface ReviewChangeInput {
  id: string;
  approve: boolean;
  revision: number;
}

/** `code_review` */
export function reviewChange(input: ReviewChangeInput): Promise<void> {
  const { id, approve, revision } = input;
  return invoke<void>('code_review', { id, approve, revision });
}

/** `code_undo` */
export function undoChange(id: string): Promise<void> {
  return invoke<void>('code_undo', { id });
}

/** `code_forget_edit` */
export function forgetEdit(id: string): Promise<void> {
  return invoke<void>('code_forget_edit', { id });
}

/* ------------------------------------------------------------------ */
/* Project selection and context (`files.rs`, `projects.rs`, `context.rs`) */
/* ------------------------------------------------------------------ */

export interface ProjectContextInput {
  directory: string;
  paths: string[];
  includeInstructions: boolean;
}

/** `code_project_context` → `ProjectContext` */
export function projectContext(input: ProjectContextInput): Promise<ProjectContext> {
  const { directory, paths, includeInstructions } = input;
  return invoke<ProjectContext>('code_project_context', { directory, paths, includeInstructions });
}

/** `code_open_folder` → selected root path, or `null` if cancelled */
export function openFolder(accountId: string): Promise<string | null> {
  return invoke<string | null>('code_open_folder', { accountId });
}

/** `code_root` → current root path for the profile, or `null` */
export function readRoot(accountId: string): Promise<string | null> {
  return invoke<string | null>('code_root', { accountId });
}

/** `code_projects` → `SavedProject[]` */
export function listProjects(accountId: string): Promise<SavedProject[]> {
  return invoke<SavedProject[]>('code_projects', { accountId });
}

/** `code_reopen_project` → root path of the reopened project */
export function reopenProject(accountId: string, id: string): Promise<string> {
  return invoke<string>('code_reopen_project', { accountId, id });
}

/* ------------------------------------------------------------------ */
/* Files (`files.rs`, `file_finder.rs`, `search.rs`)                   */
/* ------------------------------------------------------------------ */

/** `code_list_files` → `FileEntry[]` */
export function listFiles(path: string): Promise<FileEntry[]> {
  return invoke<FileEntry[]>('code_list_files', { path });
}

/** `code_read_file` → line-numbered text excerpt */
export function readFile(
  path: string,
  startLine?: number,
  lineCount?: number,
): Promise<string> {
  return invoke<string>('code_read_file', { path, startLine, lineCount });
}

/** `code_read_document` → full editable text */
export function readDocument(path: string): Promise<string> {
  return invoke<string>('code_read_document', { path });
}

/** `code_find_paths` → `FileMatches` */
export function findPaths(query: string): Promise<FileMatches> {
  return invoke<FileMatches>('code_find_paths', { query });
}

export interface SearchFilesInput {
  path: string;
  query: string;
}

/** `code_search_files` → formatted source matches */
export function searchFiles(input: SearchFilesInput): Promise<string> {
  const { path, query } = input;
  return invoke<string>('code_search_files', { path, query });
}

export interface ProjectMatchesInput {
  projectRoot: string;
  directory: string;
  query: string;
}

/** `code_project_matches` → `ProjectMatches` */
export function projectMatches(input: ProjectMatchesInput): Promise<ProjectMatches> {
  const { projectRoot, directory, query } = input;
  return invoke<ProjectMatches>('code_project_matches', { projectRoot, directory, query });
}

/* ------------------------------------------------------------------ */
/* Git and pull requests (`git.rs`, `git/actions.rs`, `git/pull_request.rs`) */
/* ------------------------------------------------------------------ */

/** `code_git_status` → `GitSummary` */
export function gitStatus(staged: boolean): Promise<GitSummary> {
  return invoke<GitSummary>('code_git_status', { staged });
}

export interface GitActionInput {
  scope: GitScope;
  action: GitAction;
}

/** `code_git_action` → `GitResult` */
export function gitAction(input: GitActionInput): Promise<GitResult> {
  const { scope, action } = input;
  return invoke<GitResult>('code_git_action', { scope, action });
}

/** `code_pull_request_context` → `PullRequestContext` */
export function pullRequestContext(scope: GitScope): Promise<PullRequestContext> {
  return invoke<PullRequestContext>('code_pull_request_context', { scope });
}

export interface OpenPullRequestInput {
  scope: GitScope;
  request: PullRequestRequest;
  publish: boolean;
}

/** `code_open_pull_request` → human-readable handoff message */
export function openPullRequest(input: OpenPullRequestInput): Promise<string> {
  const { scope, request, publish } = input;
  return invoke<string>('code_open_pull_request', { scope, request, publish });
}

/* ------------------------------------------------------------------ */
/* Worktrees (`worktrees/mod.rs`)                                      */
/* ------------------------------------------------------------------ */

/** `code_worktrees` → `Worktree[]` */
export function listWorktrees(scope: WorktreeScope): Promise<Worktree[]> {
  return invoke<Worktree[]>('code_worktrees', { scope });
}

export interface SwitchWorktreeInput {
  scope: WorktreeScope;
  action: WorktreeAction;
}

/** `code_switch_worktree` → root path of the selected worktree */
export function switchWorktree(input: SwitchWorktreeInput): Promise<string> {
  const { scope, action } = input;
  return invoke<string>('code_switch_worktree', { scope, action });
}

/* ------------------------------------------------------------------ */
/* Runs and tool execution (`execution/mod.rs`)                        */
/* ------------------------------------------------------------------ */

/** `code_begin_run` — signature preserved from old `execution.ts`. */
export function beginRun(
  key: RunKey,
  accountId: string,
  projectRoot: string,
  permissions: ExecutionPermissions,
  mode: AgentMode,
): Promise<void> {
  return invoke<void>('code_begin_run', {
    request: { key, accountId, projectRoot, permissions, mode },
  });
}

/** `code_prepare_tool` → `Prepared` approval ticket */
export function prepareTool(key: RunKey, call: ToolCall): Promise<Prepared> {
  return invoke<Prepared>('code_prepare_tool', { key, call });
}

export interface ExecuteToolInput {
  key: RunKey;
  ticket: number;
  decision: ToolDecision;
  reason: string;
  output?: Channel<CommandOutput>;
}

/** `code_execute_tool` → `ToolOutcome` */
export function executeTool(input: ExecuteToolInput): Promise<ToolOutcome> {
  const { key, ticket, decision, reason, output } = input;
  return invoke<ToolOutcome>('code_execute_tool', { key, ticket, decision, reason, output });
}

/** `code_end_run` */
export function endRun(key: RunKey): Promise<void> {
  return invoke<void>('code_end_run', { key });
}

/* ------------------------------------------------------------------ */
/* Local model (`local_model/mod.rs`)                                  */
/* ------------------------------------------------------------------ */

/** `code_local_models` → `LocalModel[]` */
export function localModels(): Promise<LocalModel[]> {
  return invoke<LocalModel[]>('code_local_models');
}

export interface LocalTurnInput {
  requestId: string;
  request: LocalTurnRequest;
  text: Channel<string>;
}

/** `code_local_turn` → assistant `Turn` */
export function localTurn(input: LocalTurnInput): Promise<Turn> {
  const { requestId, request, text } = input;
  return invoke<Turn>('code_local_turn', { requestId, request, text });
}

/** `code_cancel_local_turn` */
export function cancelLocalTurn(requestId: string): Promise<void> {
  return invoke<void>('code_cancel_local_turn', { requestId });
}

/* ------------------------------------------------------------------ */
/* Execution capabilities (`checks/mod.rs`)                            */
/* ------------------------------------------------------------------ */

export const noExecution: ExecutionCapabilities = {
  checks: [],
  commands: [],
  workspaceCommands: false,
};

/**
 * `code_execution_capabilities` → `ExecutionCapabilities`.
 * Falls back to `noExecution` on failure, as in old `executionCapabilities.ts`.
 */
export function readExecutionCapabilities(): Promise<ExecutionCapabilities> {
  return invoke<ExecutionCapabilities>('code_execution_capabilities').catch(
    () => noExecution,
  );
}

/* ------------------------------------------------------------------ */
/* Preview (`preview/mod.rs`)                                          */
/* ------------------------------------------------------------------ */

export interface OpenPreviewInput {
  request: OpenPreview;
  events: Channel<PreviewEvent>;
}

/** `code_open_preview` */
export function openPreview(input: OpenPreviewInput): Promise<void> {
  const { request, events } = input;
  return invoke<void>('code_open_preview', { request, events });
}

/** `code_control_preview` */
export function controlPreview(id: string, action: PreviewAction): Promise<void> {
  return invoke<void>('code_control_preview', { id, action });
}

/** `code_inspect_preview` → `PageReport` */
export function inspectPreview(id: string): Promise<PageReport> {
  return invoke<PageReport>('code_inspect_preview', { id });
}

/** `code_close_preview` */
export function closePreview(id: string): Promise<void> {
  return invoke<void>('code_close_preview', { id });
}
