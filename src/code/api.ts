import { Channel, invoke } from '@tauri-apps/api/core';
import type { ApprovalRequest, CodeEvent, GitSummary, ToolCall } from './types';

export const APPROVAL_OPTIONS = [
  'Yes',
  "Yes, and don't ask again for this session",
  'No, and tell the agent why',
  'Skip',
];

export async function runTool(call: ToolCall): Promise<{ text: string; failed: boolean }> {
  let text = '';
  let error = '';
  const channel = new Channel<CodeEvent>((event) => {
    if (event.type === 'text') text = event.text;
    if (event.type === 'error') error = event.message;
  });
  await invoke('code_tool', { name: call.name, arguments: call.arguments, channel });
  return { text: error || text, failed: !!error };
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

export function needsApproval(call: ToolCall): boolean {
  return ['write_file', 'edit_file', 'run_command', 'run_project_check'].includes(call.name);
}

export function buildApproval(call: ToolCall): ApprovalRequest {
  if (call.name === 'run_project_check') {
    const check = argument(call, 'check');
    const directory = argument(call, 'directory') || 'project root';
    const includeProposals = argument(call, 'includeProposals') === 'true';
    return {
      call,
      prompt: `Run ${check} in ${directory}?`,
      detail: includeProposals
        ? 'Run offline against a temporary copy with your proposed edits.'
        : 'Run offline against a temporary copy of the working files.',
      options: APPROVAL_OPTIONS,
    };
  }
  const path = argument(call, 'path') || argument(call, 'query') || 'this file';
  const prompts: Record<string, string> = {
    write_file: `Write the file ${path}?`,
    edit_file: `Apply this edit to ${path}?`,
    run_command: `Allow the command ${argument(call, 'command') || 'run_command'}?`,
  };
  const details: Record<string, string> = {
    write_file: 'The file will be staged for your review before it is written.',
    edit_file: 'The change will be staged as a diff before it is written.',
    run_command: 'Commands are not available in this build.',
  };
  return {
    call,
    prompt: prompts[call.name] ?? `Allow ${call.name}?`,
    detail: details[call.name] ?? call.arguments,
    options: APPROVAL_OPTIONS,
  };
}

export function gitStatus(staged: boolean): Promise<GitSummary> {
  return invoke<GitSummary>('code_git_status', { staged });
}
