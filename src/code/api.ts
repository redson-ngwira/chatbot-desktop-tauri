import { invoke } from '@tauri-apps/api/core';
import type { ApprovalRequest, GitSummary, ToolCall } from './types';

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

export function gitStatus(staged: boolean): Promise<GitSummary> {
  return invoke<GitSummary>('code_git_status', { staged });
}
