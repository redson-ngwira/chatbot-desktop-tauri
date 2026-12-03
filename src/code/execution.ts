import { invoke } from '@tauri-apps/api/core';
import type { ApprovalChoice, ToolCall } from './types';

export interface ExecutionPermissions {
  stageEdits: boolean;
  runChecks: boolean;
}

export interface RunKey {
  id: string;
  taskId: string;
}

export const askPermissions: ExecutionPermissions = { stageEdits: false, runChecks: false };

interface ToolOutcome {
  text: string;
  failed: boolean;
  permissions: ExecutionPermissions;
}

interface Prepared {
  ticket: number;
  needsApproval: boolean;
}

export interface ApprovalAnswer {
  choice: ApprovalChoice;
  reason: string;
}

export function beginRun(key: RunKey, accountId: string, projectRoot: string, permissions: ExecutionPermissions) {
  return invoke<void>('code_begin_run', { request: { key, accountId, projectRoot, permissions } });
}

export function endRun(key: RunKey) {
  return invoke<void>('code_end_run', { key });
}

export async function runTool(
  key: RunKey,
  call: ToolCall,
  signal: AbortSignal,
  ask: () => Promise<ApprovalAnswer>,
  executing: () => void,
  requireApproval = false,
) {
  signal.throwIfAborted();
  const prepared = await invoke<Prepared>('code_prepare_tool', { key, call });
  signal.throwIfAborted();
  if (requireApproval && !prepared.needsApproval) throw new Error('The restored action no longer requires approval. Ask the model to request it again.');
  const answer = prepared.needsApproval ? await ask() : null;
  signal.throwIfAborted();
  const decision = answer?.choice === 'always' ? 'always'
    : answer?.choice === 'yes' ? 'once'
    : answer ? 'decline'
    : 'automatic';
  if (decision !== 'decline') executing();
  return invoke<ToolOutcome>('code_execute_tool', {
    key,
    ticket: prepared.ticket,
    decision,
    reason: answer?.reason ?? '',
  });
}
