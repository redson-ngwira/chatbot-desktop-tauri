import type { ChangedFile, ChatMessage } from '../app/data.ts';
import { countDiffStat } from './diffStat.ts';

type ToolMessage = Extract<ChatMessage, { kind: 'tool' }>;
type SummaryMessage = Extract<ChatMessage, { kind: 'files-changed' }>;

const EDIT_TOOLS = new Set(['write_file', 'edit_file']);
const FILE_TOOLS = new Set([...EDIT_TOOLS, 'read_file', 'read_document']);

export interface TurnReview {
  files: ChangedFile[];
  edits: ToolMessage[];
}

export function turnReviewAt(messages: ChatMessage[], index: number, summary: SummaryMessage): TurnReview {
  const edits: ToolMessage[] = [];
  for (let i = index - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (!message || message.kind === 'user') break;
    if (message.kind === 'tool' && message.stat === 'done' && EDIT_TOOLS.has(message.name ?? '')) {
      edits.push(message);
    }
  }
  return { files: summary.files, edits: edits.reverse() };
}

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

  // Browser/canvas artifact cards render at the turn's bottom —
  // after the Files Changed card, above the composer chips —
  // matching Cursor's attachment-card order. Rust appends them
  // mid-turn (right after the tool that created them); hold them
  // here and flush after the turn summary.
  const heldArtifacts: ChatMessage[] = [];
  const finish = () => {
    if (turnId && changes.size && !explicitSummary) {
      result.push({ kind: 'files-changed', id: `changes:${turnId}`, files: [...changes.values()] });
    }
    result.push(...heldArtifacts);
    heldArtifacts.length = 0;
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
      if (path) changes.set(path, { path, stat: changes.has(path) ? undefined : countDiffStat(message.diff) });
    }
    if (turnId && (message.kind === 'browser-artifact' || message.kind === 'canvas-artifact')) {
      heldArtifacts.push(message);
      continue;
    }
    result.push(message);
  }
  finish();
  return result;
}
