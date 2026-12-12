// Wire shape of `agent://event` payloads (extracted from
// tauriDataSource.ts for the file-size budget). Evidence:
// protocol.rs:13 AGENT_EVENT="agent://event"; protocol.rs:149-167
// AgentEvent serde tag="type" rename_all kebab-case, fields camelCase.
// Tool rows inside `message`/`tool-update` may carry the additive
// optional `callId`/`name`/`argsJson` call identity (see the `tool`
// variant of `ChatMessage` in data.ts); absent on legacy rows.
import type { ChatMessage, ContextCompactionNotice } from './data.ts';

export type AgentEventWire =
  | { type: 'message'; sessionId: string; message: ChatMessage }
  | { type: 'assistant-delta'; sessionId: string; messageId: string; text: string }
  | { type: 'reasoning-delta'; sessionId: string; messageId: string; text: string }
  | { type: 'assistant-draft-reset'; sessionId: string; messageId: string }
  | { type: 'tool-update'; sessionId: string; message: ChatMessage }
  | ({ type: 'context-compacted'; sessionId: string } & ContextCompactionNotice)
  | { type: 'turn-done'; sessionId: string; workedLabel?: string; outcome?: string }
  | { type: 'turn-error'; sessionId: string; message: string }
  | { type: 'session-updated'; sessionId: string };

export const AGENT_TURN_NOTICE = 'redchats-agent-turn-notice';
export type AgentTurnNotice = { sessionId: string; failed: boolean };

export const AGENT_EVENT = 'agent://event';
export const DATA_CHANGED_EVENT = 'redchats-agent-data-changed';
