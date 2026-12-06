/* ------------------------------------------------------------------ */
/* Conversation turns and tool calls (old src/code/types.ts)           */
/* ------------------------------------------------------------------ */

export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface Turn {
  role: string;
  content: string;
  calls?: ToolCall[];
  toolId?: string;
  failed?: boolean;
  trace?: { state: 'failed' | 'skipped' | 'interrupted' | 'succeeded'; durationMs?: number };
}

/* ------------------------------------------------------------------ */
/* Approvals (old src/code/types.ts)                                   */
/* ------------------------------------------------------------------ */

export type ApprovalChoice = 'yes' | 'always' | 'no' | 'skip';

export interface ApprovalRequest {
  call: ToolCall;
  prompt: string;
  detail: string;
  options: string[];
  command?: string;
}

export interface ApprovalAnswer {
  choice: ApprovalChoice;
  reason: string;
}

/* ------------------------------------------------------------------ */
/* Local model (`crates/local-model`, `local_model/mod.rs`)           */
/* ------------------------------------------------------------------ */

/** Rust `LocalModel` (camelCase `inputTokens`). */
export interface LocalModel {
  id: string;
  inputTokens: number;
}

/** Name used by the old frontend (`context/modelLimits.ts`) for the same payload. */
export type CodingModel = LocalModel;

/** Context fields of a local turn (old `localModel.ts` `LocalContext`). */
export interface LocalContext {
  directory: string;
  paths: string[];
  includeInstructions: boolean;
}

/** Rust `LocalTurnRequest` (camelCase), sent as the `request` argument. */
export interface LocalTurnRequest {
  model: string;
  messages: Turn[];
  directory: string;
  paths: string[];
  includeInstructions: boolean;
}
