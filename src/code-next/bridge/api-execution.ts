/**
 * Typed Tauri bridge for Code mode — staged changes, project context,
 * run/tool execution, local model and execution capabilities wrappers
 * (split from `api.ts` by domain; command names and argument shapes
 * unchanged).
 *
 * `buildApproval` lives here rather than in a separate approvals module:
 * it is pure local logic that builds the approval prompt for a tool call
 * immediately before `prepareTool`/`executeTool` in this file's execution
 * flow, and issues no command of its own.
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
  LocalModel,
  LocalTurnRequest,
  Prepared,
  ProjectContext,
  RunKey,
  ToolCall,
  ToolDecision,
  ToolOutcome,
  Turn,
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
/* Project context (`context.rs`)                                      */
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
