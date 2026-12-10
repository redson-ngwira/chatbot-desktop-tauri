import type { ChangedFile, ChatMessage } from '../app/data.ts';

type ToolMessage = Extract<ChatMessage, { kind: 'tool' }>;

const EDIT_TOOLS = new Set(['write_file', 'edit_file']);
const FILE_TOOLS = new Set([...EDIT_TOOLS, 'read_file', 'read_document']);

export function toolFilePath(message: ToolMessage): string | undefined {
  if (message.name && FILE_TOOLS.has(message.name)) return toolPath(message);
}

export function toolDirectoryPath(message: ToolMessage): string | undefined {
  if (message.name === 'create_directory') return toolPath(message);
}

function toolPath(message: ToolMessage): string | undefined {
  if (!message.argsJson) return;
  try {
    const args = JSON.parse(message.argsJson) as { path?: unknown } | null;
    if (typeof args?.path === 'string' && args.path.trim()) return args.path;
  } catch {
    // Legacy and malformed calls remain visible without a file action.
  }
}

/** Summarize successful edits after each turn, including restored threads. */
export function withTurnChanges(messages: ChatMessage[]): ChatMessage[] {
  const result: ChatMessage[] = [];
  const changes = new Map<string, ChangedFile>();
  let turnId: string | undefined;
  let explicitSummary = false;

  const finish = () => {
    if (turnId && changes.size && !explicitSummary) {
      result.push({ kind: 'files-changed', id: `changes:${turnId}`, files: [...changes.values()] });
    }
    changes.clear();
    explicitSummary = false;
  };

  for (const message of messages) {
    if (message.kind === 'user') {
      finish();
      turnId = message.id;
    } else if (message.kind === 'files-changed') {
      explicitSummary = true;
    } else if (message.kind === 'tool' && message.stat === 'done' && EDIT_TOOLS.has(message.name ?? '')) {
      const path = toolFilePath(message);
      if (path) changes.set(path, { path });
    }
    result.push(message);
  }
  finish();
  return result;
}
