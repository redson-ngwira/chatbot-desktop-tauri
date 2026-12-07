// Suggestion provider seam (S2-18; conversation C-52 ghost consumer).
// Local deterministic sources only — prompt index (S2-16), command
// registry (S2-17), instruction enables (P8-9 as accepted input data).
// No model call here: a model-backed provider is a custom provider the
// host supplies, and any billable leg must pass the S2-19 policy gate
// (loop/spawnPolicy.ts) first. Absence is an explicit empty result with
// a reason, never a fabricated completion.
import type { PromptIndex } from '../record/promptIndex.ts';
import { queryPromptIndex } from '../record/promptIndex.ts';
import type { CommandDefinition } from '../loop/policy/commandRegistry.ts';

export type SuggestionSource = 'prompt-index' | 'command-registry' | 'instruction-enable';
export type SuggestionKind = 'prompt' | 'command' | 'prefix';

export interface GhostSuggestion {
  text: string;
  source: SuggestionSource;
  /** Why this suggestion (e.g. `recent-prompt:<taskId>`). */
  reason: string;
  kind: SuggestionKind;
}
export type SuggestionResult =
  | { status: 'suggestion'; suggestion: GhostSuggestion }
  | { status: 'empty'; reason: string };

export interface SuggestionProviderInput {
  /** Current composer buffer; ghost text applies to the empty buffer. */
  buffer: string;
  taskId?: string;
  promptIndex?: PromptIndex | null;
  commands?: readonly CommandDefinition[];
  instructionEnables?: Record<string, { enabled: boolean; digest?: string }>;
}
export type SuggestionProvider =
  (input: SuggestionProviderInput) => SuggestionResult | Promise<SuggestionResult>;

/**
 * Default local provider. Empty buffer: most recent submitted prompt
 * for this task, else most recent pooled prompt. Buffer `/`: first
 * registered command token. Anything else: explicit empty result.
 * Instruction enables never fabricate text (accepted input only).
 */
export function suggestNextPrompt(input: SuggestionProviderInput): SuggestionResult {
  const buffer = input.buffer ?? '';
  if (buffer.trim() === '/') {
    const first = input.commands?.[0];
    return first === undefined
      ? { status: 'empty', reason: 'no-registered-commands' }
      : {
          status: 'suggestion',
          suggestion: {
            text: first.token.startsWith('/') ? first.token : `/${first.name}`,
            source: 'command-registry', reason: `first-registered-command:${first.id}`, kind: 'command',
          },
        };
  }
  if (buffer.trim() !== '') return { status: 'empty', reason: 'buffer-not-empty' };
  const index = input.promptIndex;
  if (index === undefined || index === null) return { status: 'empty', reason: 'no-suggestion-source-data' };
  const scoped = input.taskId !== undefined ? queryPromptIndex(index, '', { taskId: input.taskId, limit: 1 })[0] : undefined;
  const entry = scoped ?? queryPromptIndex(index, '', { limit: 1 })[0];
  if (entry === undefined) return { status: 'empty', reason: 'no-prior-prompts' };
  const ownTask = scoped !== undefined;
  return {
    status: 'suggestion',
    suggestion: {
      text: entry.text, source: 'prompt-index',
      reason: ownTask ? `recent-prompt:${entry.taskId}` : `pooled-recent-prompt:${entry.taskId}`,
      kind: 'prompt',
    },
  };
}

/** Stateless default provider (sync; satisfies every local source). */
export const defaultSuggestionProvider: SuggestionProvider = (input) => suggestNextPrompt(input);

/** Provider closing over session-owned data; call input wins per-field. */
export function createSuggestionProvider(deps: {
  promptIndex?: PromptIndex | null; commands?: readonly CommandDefinition[];
  instructionEnables?: Record<string, { enabled: boolean; digest?: string }>;
  taskId?: string;
  provider?: SuggestionProvider;
}): SuggestionProvider {
  const base = deps.provider ?? defaultSuggestionProvider;
  return (input) => base({
    promptIndex: input.promptIndex ?? deps.promptIndex,
    commands: input.commands ?? deps.commands,
    instructionEnables: input.instructionEnables ?? deps.instructionEnables,
    taskId: input.taskId ?? deps.taskId,
    buffer: input.buffer,
  });
}

// --- Accept semantics data (C-52 rendered by the composer) ---
// Tab/Right accept the ghost as editable buffer text; Escape clears it
// for the episode; Enter never accepts/sends it (composer-owned).

export const SUGGESTION_ACCEPT_KEYS = ['Tab', 'ArrowRight'] as const;
export const SUGGESTION_CLEAR_KEYS = ['Escape'] as const;
export type GhostAcceptance = 'accept' | 'clear' | 'ignore';
export function ghostAcceptanceForKey(key: string): GhostAcceptance {
  if (key === 'Tab' || key === 'ArrowRight') return 'accept';
  if (key === 'Escape') return 'clear';
  return 'ignore';
}
