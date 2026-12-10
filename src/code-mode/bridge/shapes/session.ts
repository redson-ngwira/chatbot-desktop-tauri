// Boundary record shapes (P0 §Persistence; bridge B-F2/B-C14/B-C15/B-M4).
// `Turn`/`ToolCall` mirror the frozen transcript boundary additively:
// new fields are optional only, absent means unknown/not recorded, and
// unknown fields are preserved by session storage, never stripped by a
// wrapper. Bridge owns no storage format; session persists these records.

import type { ToolKind } from './run.ts';
import type { TurnAttachment } from './media.ts';

export type TurnRole = 'user' | 'assistant' | 'tool';

export interface ToolCall {
  id: string;
  name: string;
  /** JSON text of the call arguments, as streamed and persisted. */
  arguments: string;
}

/** Free-form trace facts on a turn (e.g. `state: "interrupted"`). */
export interface TurnTrace {
  state?: string;
  [key: string]: unknown;
}

export interface Turn {
  role: TurnRole;
  content: string;
  calls?: ToolCall[];
  toolId?: string;
  failed?: boolean;
  trace?: TurnTrace;
  /**
   * Per-turn reasoning/effort echo (B-C15, C-30). Distinct from catalog
   * `reasoningLevels`: absent = unknown, never fabricated client-side,
   * unknown values preserved verbatim. Population is backend-gated.
   */
  reasoning?: string;
  /** Route-truth echo (B-C14): model that actually served the turn. */
  servedModel?: string;
  /** Route-truth echo (B-C14): previous route when fallback served it. */
  fallbackFrom?: string;
  /**
   * Attachments additive beside string `content` (B-M4). Persisted
   * references only (upload ids); never inline data URLs or blob URLs.
   */
  attachments?: TurnAttachment[];
}

/**
 * The single recoverable pending approval session persists while the
 * waiter is open. Bridge defines the boundary fields; session owns the
 * storage record that carries them.
 */
export interface PendingApproval {
  callId: string;
  tool: string;
  kind: ToolKind;
  prompt: string;
  detail: string;
}
