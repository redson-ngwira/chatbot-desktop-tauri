import type { ToolCall, Turn } from './types';

export interface PendingApproval {
  callId: string;
  directory: string;
}

const recoverableTools = new Set(['write_file', 'edit_file', 'create_directory', 'run_project_check', 'run_project_command']);

export function unresolvedCalls(turns: Turn[]): ToolCall[] {
  let tail = turns.length - 1;
  while (tail >= 0 && turns[tail].role === 'tool') tail--;
  const calls = turns[tail]?.role === 'assistant' ? turns[tail].calls : undefined;
  if (!calls?.length) return [];
  const answered = new Set(turns.slice(tail + 1).map((turn) => turn.toolId));
  return calls.filter((call) => !answered.has(call.id));
}

export function recoverApproval(turns: Turn[], pending?: PendingApproval) {
  if (typeof pending?.callId !== 'string' || !pending.callId || pending.callId.length > 200 ||
      typeof pending.directory !== 'string' || pending.directory.length > 1024) return;
  const [call] = unresolvedCalls(turns);
  if (!call || call.id !== pending.callId || !recoverableTools.has(call.name) ||
      call.arguments.length > 132_000) return;
  try {
    const args: unknown = JSON.parse(call.arguments);
    if (!args || typeof args !== 'object' || Array.isArray(args)) return;
    if (call.name === 'run_project_command' &&
        (!('program' in args) || typeof args.program !== 'string' || !('args' in args) ||
          !Array.isArray(args.args) || args.args.some((arg) => typeof arg !== 'string'))) return;
  } catch {
    return;
  }
  return { call, directory: pending.directory };
}
