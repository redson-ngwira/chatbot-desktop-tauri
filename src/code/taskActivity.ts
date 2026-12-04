import type { ToolCall, Turn } from './types';
import type { LiveTool } from './trace';

export interface TaskAction {
  key: string;
  call: ToolCall;
  result?: Turn;
  label: string;
  kind: 'read' | 'edit' | 'command' | 'other';
  path?: string;
  scope?: string;
  summary?: string;
}

export function actionState(action: TaskAction, live?: LiveTool, restoredId?: string) {
  const saved = action.result?.trace?.state;
  if (saved === 'interrupted' || saved === 'skipped' || saved === 'failed' || saved === 'succeeded') return saved;
  return action.result
    ? action.result.failed ? 'failed' : 'succeeded'
    : action.call.id === live?.callId ? live.state
      : action.call.id === restoredId ? 'approval' : 'queued';
}

export interface TaskStep {
  index: number;
  message: Turn;
  actions: TaskAction[];
}

function displayAction(call: ToolCall) {
  let args: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(call.arguments);
    if (value && typeof value === 'object') args = value as Record<string, unknown>;
  } catch {
    // Saved transcripts may contain shortened tool arguments.
  }
  const path = typeof args.path === 'string' ? args.path : undefined;
  const file = path || 'project files';
  switch (call.name) {
    case 'list_files': return { kind: 'read', label: `List ${file}`, path } as const;
    case 'read_file': return { kind: 'read', label: `Read ${file}`, path } as const;
    case 'search_files': return { kind: 'read', label: `Search ${file}`, summary: typeof args.query === 'string' ? args.query : undefined } as const;
    case 'create_directory': return { kind: 'edit', label: `Create folder ${file}` } as const;
    case 'write_file': return { kind: 'edit', label: `Propose ${file}`, path } as const;
    case 'edit_file': return { kind: 'edit', label: `Edit ${file}`, path } as const;
    case 'run_command':
    case 'run_project_check':
    case 'run_project_command': {
      const command = args.check || args.program;
      const tokens = Array.isArray(args.args) ? args.args.filter((token) => typeof token === 'string') : [];
      return {
        kind: 'command',
        label: typeof command === 'string' ? `Run ${command}` : 'Run project command',
        scope: typeof args.directory === 'string' ? args.directory || 'Project root' : undefined,
        summary: tokens.length ? tokens.map((token) => /\s/.test(token) ? JSON.stringify(token) : token).join(' ') : undefined,
      } as const;
    }
    default: return { kind: 'other', label: call.name.replaceAll('_', ' ') } as const;
  }
}

export function taskActivity(turns: Turn[]): TaskStep[] {
  const steps: TaskStep[] = [];
  for (let index = 0; index < turns.length; index++) {
    const message = turns[index];
    const start = index;
    const results = new Map<string, Turn>();
    if (message.role === 'assistant') {
      while (turns[index + 1]?.role === 'tool') {
        const result = turns[++index];
        if (result.toolId) results.set(result.toolId, result);
      }
    }
    const actions = message.calls?.map((call, position) => ({ key: `${start}-${position}`, call, result: results.get(call.id), ...displayAction(call) })) ?? [];
    steps.push({ index: start, message, actions });
  }
  return steps;
}
