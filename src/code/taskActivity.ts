import type { ToolCall, Turn } from './types';

export interface TaskAction {
  call: ToolCall;
  result?: Turn;
  label: string;
  kind: 'read' | 'edit' | 'command' | 'other';
  path?: string;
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
    case 'search_files': return { kind: 'read', label: `Search ${file}` } as const;
    case 'write_file': return { kind: 'edit', label: `Propose ${file}`, path } as const;
    case 'edit_file': return { kind: 'edit', label: `Edit ${file}`, path } as const;
    case 'run_command':
    case 'run_project_check':
    case 'run_project_command': {
      const command = args.check || args.program;
      return { kind: 'command', label: typeof command === 'string' ? `Run ${command}` : 'Run project command' } as const;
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
    const actions = message.calls?.map((call) => ({ call, result: results.get(call.id), ...displayAction(call) })) ?? [];
    steps.push({ index: start, message, actions });
  }
  return steps;
}
