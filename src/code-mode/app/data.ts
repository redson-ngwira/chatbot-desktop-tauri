// Shared Code UI data contract (all three UI-rebuild agents use exactly this shape).
// The mock mirrors the user's Cursor screenshots (docs/ui-references/cursor-user/):
// "General chat" vs the `nsx` repo, MT5 plan card, Edited/Ran rows, green diff (23_11_56).
// Client-only in-memory state; the coordinator wires the real bridge source later.

import type { ComposerMode, ContextChip } from '../composer/composerLogic.ts';
import { INITIAL_MESSAGES, INITIAL_SESSIONS, MODELS } from './mockFixtures.ts';
import {
  queuedMessageTexts, withQueuedMessage, withoutQueuedMessage, type QueuedMessage,
} from '../composer/composerLogic.ts';
import { getWorkspaceRoot } from './workspaceRoot.ts';

export interface SessionItem {
  id: string;
  title: string;
  updatedLabel: string;
  status?: 'running' | 'done' | 'waiting';
  unread?: boolean;
  /** Pinned sessions sit in the sidebar Pinned section (00_42_27). */

  pinned?: boolean;
  /** Canonical workspace root this session belongs to (sidebar grouping
   * by repository). Absent = rootless ("No Repo"): legacy sessions and
   * chats started without a folder. */
  root?: string;
}

/** Sidebar title derived from a first user message (mirrors the host
 * rule in `redchats-state`): whitespace collapses, capped at 48 chars
 * with an ellipsis when truncated. Null for blank messages. */
export function deriveSessionTitle(text: string): string | null {
  const marker = '\n</side-chat-context>\n\n';
  const end = text.startsWith('<side-chat-context>\n') ? text.indexOf(marker) : -1;
  const prompt = end >= 0 ? text.slice(end + marker.length) : text;
  const collapsed = prompt.split(/\s+/).filter((w) => w !== '').join(' ');
  if (collapsed === '') return null;
  const chars = [...collapsed];
  if (chars.length <= 48) return collapsed;
  return `${chars.slice(0, 48).join('')}…`;
}

/** Optimistic first-send mirror of the host rules (the host stays
 * authoritative): a default-titled session takes its title from the
 * message, and a rootless session binds the selected workspace root. */
export function noteFirstSend(session: SessionItem, text: string, root: string | null): void {
  if (session.title === 'New chat') {
    const derived = deriveSessionTitle(text);
    if (derived !== null) session.title = derived;
  }
  if (session.root === undefined && root !== null) session.root = root;
}

export interface DiffLine {
  kind: 'add' | 'del' | 'ctx';
  text: string;
  /** Gutter number (new-side for add/ctx, old-side for del). */
  oldNo?: number;
  newNo?: number;
}

export interface ChangedFile {
  path: string;
  stat?: string;
}

/** Tool rows may carry the originating call identity (additive,
 * optional): `callId`/`name`/`argsJson` echo the server/provider call
 * for `/api/agent/turn` transcript rebuilds. Absent on legacy rows. */
export type ChatMessage =
  | { kind: 'user'; id: string; text: string; mode?: ComposerMode }
  | { kind: 'assistant'; id: string; text: string; thoughtLabel?: string; thoughtBody?: string; workedLabel?: string }
  | { kind: 'tool'; id: string; verb: string; target: string; stat?: string; detail?: string; diff?: DiffLine[]; files?: string[]; callId?: string; name?: string; argsJson?: string }
  | { kind: 'plan'; id: string; title: string; summary: string }
  | { kind: 'mode-switch'; id: string; state: string; reason: string; target: string }
  | { kind: 'build'; id: string; planId: string; title: string; todos: { text: string; status: string }[] }
  | { kind: 'files-changed'; id: string; files: ChangedFile[] }
  | { kind: 'canvas-artifact'; id: string; title: string; file: string }
  | { kind: 'browser-artifact'; id: string; title: string; url: string; selector?: string };

/** Per-send options from the composer. `model` and `mode` are forwarded
 * to the Tauri host; `attachmentIds` remain source-specific context. */
export interface SendOptions {
  /** Plain text used for the optimistic conversation title. */
  titleText?: string;
  model?: string;
  mode?: ComposerMode;
  attachmentIds?: string[];
  contextFiles?: ContextChip[];
  /** Plan-build hand-off: host appends the Build progress segment
   * and offers `todo_write` for this turn when present. */
  planBuild?: {
    documentId?: string;
    kind: string;
    title: string;
    todos: { text: string; status: string }[];
  };
}

export type QueueOptions = Pick<SendOptions, 'mode' | 'model' | 'contextFiles' | 'attachmentIds'> & { steer?: boolean };

export interface ContextCompactionNotice {
  olderTurns: number;
  toolRounds: number;
  carriedNotes: boolean;
}

export interface CodeDataSource {
  sessions(): SessionItem[];
  messages(sessionId: string): ChatMessage[];
  contextCompaction?(sessionId: string): ContextCompactionNotice | undefined;
  send(sessionId: string, text: string, opts?: SendOptions): void;
  /** True while a host turn for this session is in flight (stop-button state). */
  isSending?(sessionId: string): boolean;
  /** Cancel the session's turn: host `agent_cancel_turn` where available, plus local sending-state clearing. */
  cancel?(sessionId: string): void;
  /** Queue a follow-up while a turn runs (the host drains it after the turn). Resolves the queue length; rejects on host failure so the composer can surface a fault note. Absent = local preview queue in the composer. */
  queueMessage?(sessionId: string, text: string, options?: QueueOptions): Promise<number>;
  /** Queued texts for display (host peek cache in Tauri; local list in preview). */
  queuedMessages?(sessionId: string): string[];
  /** Remove one displayed queued text by index (display cache only — the host surface has no dequeue command). */
  removeQueuedMessage?(sessionId: string, index: number): boolean;
  createSession(): SessionItem;
  resolveSessionId?(sessionId: string): Promise<string>;
  /** Create bound to an explicit root (null = rootless "No Repo" chat),
   * overriding the current-workspace default `createSession()` uses. */
  createSessionInRoot?(root: string | null): SessionItem;
  models(): { id: string; label: string; facts?: string; unavailable?: string }[];
  folderName(): string;
  /** Overflow-menu mutations (mock-backed; real seam wires later). */
  setPinned(sessionId: string, pinned: boolean): void;
  renameSession(sessionId: string, title: string): void;
  setUnread(sessionId: string, unread: boolean): void;
  forkSession(sessionId: string): SessionItem | null;
  archiveSession(sessionId: string): void;
  /** Permanently delete a conversation after the host saves the change. */
  deleteSession?(sessionId: string): Promise<void>;
}

/** Fresh in-memory mock source (used by tests; `mockDataSource` is the shared instance). */
export function createMockDataSource(): CodeDataSource {
  const sessions: SessionItem[] = INITIAL_SESSIONS.map((s) => ({ ...s }));
  const messagesBySession = new Map<string, ChatMessage[]>(
    Object.entries(INITIAL_MESSAGES).map(([id, msgs]) => [id, msgs.map((m) => ({ ...m }))]),
  );
  const queuedBySession = new Map<string, QueuedMessage[]>(); // preview queue (local-only outside Tauri)
  let sessionCounter = 0;
  let messageCounter = 0;
  let queueCounter = 0;

  function nextMessageId(prefix: string): string {
    messageCounter += 1;
    return `${prefix}-${messageCounter}-mock`;
  }

  function createInRoot(root: string | null): SessionItem {
    sessionCounter += 1;
    const item: SessionItem = {
      id: `new-chat-${sessionCounter}`,
      title: 'New chat',
      updatedLabel: 'now',
      status: 'done',
      ...(root !== null && root.trim() !== '' ? { root } : {}),
    };
    sessions.unshift(item);
    messagesBySession.set(item.id, []);
    return { ...item };
  }

  return {
    sessions(): SessionItem[] {
      return sessions.map((s) => ({ ...s }));
    },

    messages(sessionId: string): ChatMessage[] {
      return (messagesBySession.get(sessionId) ?? []).map((m) => ({ ...m }));
    },

    send(sessionId: string, text: string, opts?: SendOptions): void {
      const trimmed = text.trim();
      if (trimmed === '') return;
      const list = messagesBySession.get(sessionId) ?? [];
      list.push({ kind: 'user', id: nextMessageId('user'), text: trimmed, mode: opts?.mode ?? 'code' });
      list.push({
        kind: 'assistant',
        id: nextMessageId('assistant'),
        text: 'Got it — I will work on that in this preview session.',
        thoughtLabel: 'Thought briefly',
      });
      messagesBySession.set(sessionId, list);
      const session = sessions.find((s) => s.id === sessionId);
      if (session) {
        session.updatedLabel = 'now';
        noteFirstSend(session, trimmed, getWorkspaceRoot());
      }
    },

    isSending(): boolean { return false; }, // mock send completes synchronously

    // Preview queue: local-only (the composer labels it preview outside
    // Tauri). Cap/blank rules come from the pure composer queue logic.
    async queueMessage(sessionId: string, text: string): Promise<number> {
      const next = withQueuedMessage(queuedBySession.get(sessionId) ?? [], {
        id: `q-${queueCounter += 1}`, text,
      });
      queuedBySession.set(sessionId, next);
      return next.length;
    },

    queuedMessages(sessionId: string): string[] {
      return queuedMessageTexts(queuedBySession.get(sessionId) ?? []);
    },

    removeQueuedMessage(sessionId: string, index: number): boolean {
      const list = queuedBySession.get(sessionId) ?? [];
      const item = list[index];
      if (!item) return false;
      queuedBySession.set(sessionId, withoutQueuedMessage(list, item.id));
      return true;
    },

    createSession(): SessionItem {
      // Bind the currently selected workspace root (store), exactly
      // like the Tauri source, so every creation path files the new
      // chat under its folder without call-site changes.
      return createInRoot(getWorkspaceRoot());
    },

    createSessionInRoot(root: string | null): SessionItem {
      return createInRoot(root);
    },

    models() {
      return MODELS.map((m) => ({ ...m }));
    },

    folderName(): string {
      return 'nsx';
    },

    setPinned(sessionId: string, pinned: boolean): void {
      const session = sessions.find((s) => s.id === sessionId);
      if (session) session.pinned = pinned;
    },

    renameSession(sessionId: string, title: string): void {
      const trimmed = title.trim();
      if (trimmed === '') return;
      const session = sessions.find((s) => s.id === sessionId);
      if (session) session.title = trimmed;
    },

    setUnread(sessionId: string, unread: boolean): void {
      const session = sessions.find((s) => s.id === sessionId);
      if (session) session.unread = unread;
    },

    forkSession(sessionId: string): SessionItem | null {
      const source = sessions.find((s) => s.id === sessionId);
      if (!source) return null;
      sessionCounter += 1;
      const item: SessionItem = {
        id: `fork-${sessionCounter}`,
        title: `Copy of ${source.title}`,
        updatedLabel: 'now',
        status: 'done',
        ...(source.root !== undefined ? { root: source.root } : {}),
      };
      sessions.unshift(item);
      const copied = (messagesBySession.get(sessionId) ?? []).map((m) => ({ ...m }));
      messagesBySession.set(item.id, copied);
      return { ...item };
    },

    archiveSession(sessionId: string): void {
      const idx = sessions.findIndex((s) => s.id === sessionId);
      if (idx >= 0) sessions.splice(idx, 1);
      messagesBySession.delete(sessionId);
      queuedBySession.delete(sessionId);
    },
  };
}

export const mockDataSource: CodeDataSource = createMockDataSource();
