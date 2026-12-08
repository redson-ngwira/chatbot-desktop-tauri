// Shared Code UI data contract (all three UI-rebuild agents use exactly this shape).
// The mock mirrors the user's Cursor screenshots (docs/ui-references/cursor-user/):
// "General chat" vs the `nsx` repo, MT5 plan card, Edited/Ran rows, green diff (23_11_56).
// Client-only in-memory state; the coordinator wires the real bridge source later.

import { INITIAL_MESSAGES, INITIAL_SESSIONS, MODELS } from './mockFixtures.ts';

export interface SessionItem {
  id: string;
  title: string;
  updatedLabel: string;
  status?: 'running' | 'done' | 'waiting';
  unread?: boolean;
  /** Pinned sessions sit in the sidebar Pinned section (00_42_27). */

  pinned?: boolean;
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

export type ChatMessage =
  | { kind: 'user'; id: string; text: string }
  | { kind: 'assistant'; id: string; text: string; thoughtLabel?: string; thoughtBody?: string; workedLabel?: string }
  | { kind: 'tool'; id: string; verb: string; target: string; stat?: string; detail?: string; diff?: DiffLine[]; files?: string[] }
  | { kind: 'plan'; id: string; title: string; summary: string }
  | { kind: 'files-changed'; id: string; files: ChangedFile[] }
  | { kind: 'canvas-artifact'; id: string; title: string; file: string }
  | { kind: 'browser-artifact'; id: string; title: string; url: string };

/** Per-send options from the composer. `model` is forwarded to the host;
 * `mode`/`attachmentIds` ride along for sources that support them (the
 * Tauri host's agent_send_message has no mode/attachment params today). */
export interface SendOptions {
  model?: string;
  mode?: string;
  attachmentIds?: string[];
}

export interface CodeDataSource {
  sessions(): SessionItem[];
  messages(sessionId: string): ChatMessage[];
  send(sessionId: string, text: string, opts?: SendOptions): void;
  /** True while a host turn for this session is in flight (stop-button state). */
  isSending?(sessionId: string): boolean;
  /** Best-effort local cancel of the sending state (host has no cancel command). */
  cancel?(sessionId: string): void;
  createSession(): SessionItem;
  models(): { id: string; label: string; facts?: string; unavailable?: string }[];
  folderName(): string;
  /** Overflow-menu mutations (mock-backed; real seam wires later). */
  setPinned(sessionId: string, pinned: boolean): void;
  renameSession(sessionId: string, title: string): void;
  setUnread(sessionId: string, unread: boolean): void;
  forkSession(sessionId: string): SessionItem | null;
  archiveSession(sessionId: string): void;
}

/** Fresh in-memory mock source (used by tests; `mockDataSource` is the shared instance). */
export function createMockDataSource(): CodeDataSource {
  const sessions: SessionItem[] = INITIAL_SESSIONS.map((s) => ({ ...s }));
  const messagesBySession = new Map<string, ChatMessage[]>(
    Object.entries(INITIAL_MESSAGES).map(([id, msgs]) => [id, msgs.map((m) => ({ ...m }))]),
  );
  let sessionCounter = 0;
  let messageCounter = 0;

  function nextMessageId(prefix: string): string {
    messageCounter += 1;
    return `${prefix}-${messageCounter}-mock`;
  }

  return {
    sessions(): SessionItem[] {
      return sessions.map((s) => ({ ...s }));
    },

    messages(sessionId: string): ChatMessage[] {
      return (messagesBySession.get(sessionId) ?? []).map((m) => ({ ...m }));
    },

    send(sessionId: string, text: string, _opts?: SendOptions): void { // mock: opts accepted, reply is canned
      const trimmed = text.trim();
      if (trimmed === '') return;
      const list = messagesBySession.get(sessionId) ?? [];
      list.push({ kind: 'user', id: nextMessageId('user'), text: trimmed });
      list.push({
        kind: 'assistant',
        id: nextMessageId('assistant'),
        text: 'Got it — I will work on that in this preview session.',
        thoughtLabel: 'Thought briefly',
      });
      messagesBySession.set(sessionId, list);
      const session = sessions.find((s) => s.id === sessionId);
      if (session) session.updatedLabel = 'now';
    },

    isSending(): boolean { return false; }, // mock send completes synchronously

    createSession(): SessionItem {
      sessionCounter += 1;
      const item: SessionItem = {
        id: `new-chat-${sessionCounter}`,
        title: 'New chat',
        updatedLabel: 'now',
        status: 'done',
      };
      sessions.unshift(item);
      messagesBySession.set(item.id, []);
      return { ...item };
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
    },
  };
}

export const mockDataSource: CodeDataSource = createMockDataSource();
