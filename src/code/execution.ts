import { Channel, invoke } from '@tauri-apps/api/core';
import type { ApprovalChoice, ToolCall } from './types';
import type { OutputStream } from './trace';
import type { AgentMode } from './agentMode';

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

export function beginRun(key: RunKey, accountId: string, projectRoot: string, permissions: ExecutionPermissions, mode: AgentMode) {
  return invoke<void>('code_begin_run', { request: { key, accountId, projectRoot, permissions, mode } });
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
  options: { requireApproval?: boolean; onOutput?: (stream: OutputStream, text: string) => void } = {},
) {
  signal.throwIfAborted();
  const prepared = await invoke<Prepared>('code_prepare_tool', { key, call });
  signal.throwIfAborted();
  if (options.requireApproval && !prepared.needsApproval) throw new Error('The restored action no longer requires approval. Ask the model to request it again.');
  const answer = prepared.needsApproval ? await ask() : null;
  signal.throwIfAborted();
  const decision = answer?.choice === 'always' ? 'always'
    : answer?.choice === 'yes' ? 'once'
    : answer ? 'decline'
    : 'automatic';
  if (decision !== 'decline') executing();
  const report = options.onOutput;
  const decoders = { stdout: new TextDecoder(), stderr: new TextDecoder() };
  const output = report && decision !== 'decline'
    ? new Channel<{ stream: OutputStream; bytes: number[] }>(({ stream, bytes }) => {
        if (!signal.aborted && (stream === 'stdout' || stream === 'stderr')) {
          report(stream, decoders[stream].decode(Uint8Array.from(bytes), { stream: true }));
        }
      })
    : undefined;
  return invoke<ToolOutcome>('code_execute_tool', {
    key,
    ticket: prepared.ticket,
    decision,
    reason: answer?.reason ?? '',
    output,
  });
}
