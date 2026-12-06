/**
 * Context budgeting for Code tasks — a minimal, faithful reimplementation
 * of the previous tree's `context/modelHistory`, `context/modelLimits`,
 * `context/textLimits` and the deterministic half of `context/checkpoint`.
 *
 * Behaviour preserved:
 * - Account-profile wire cap of 148,000 bytes per model request (74 entries,
 *   60,000-byte prompt cap); the local-profile cap is 68,000 bytes (54
 *   entries, 20,000-byte prompt cap). When a model advertises token counts,
 *   the wire budget is additionally bounded by `inputTokens * 3` minus a
 *   byte allowance for tool schema/system overhead and project sources.
 * - Histories inside both budgets are sent unchanged. Larger histories are
 *   compacted group-by-group (an assistant tool-call batch and its tool
 *   results stay together), oversized turns are clipped, and the archived
 *   prefix is replaced by an anchor user turn plus an assistant checkpoint
 *   built by `checkpointFor`.
 * - A previously stored checkpoint is reused when nothing new is archived;
 *   its optional LLM synthesis is preserved verbatim when still valid.
 *
 * The LLM synthesis round-trip itself lives in `./synthesis` and is driven
 * by the session hook (account profile only); this module builds/validates
 * deterministic checkpoints and splices any stored synthesis into the
 * archival message `modelHistory` produces.
 *
 * Implementation is split by domain into `./textLimits` (byte sizes,
 * clipping, turn compaction), `./checkpoint` (checkpoint/synthesis
 * validation and construction) and `./modelHistory` (model/limit types,
 * `historyLimits`, and history compaction). This barrel re-exports every
 * name previously defined here so existing `./contextBudget` importers
 * are unchanged.
 */
export { clip, compactTurn, jsonBytes, utf8Bytes } from './textLimits';
export {
  SYNTHESIS_BYTES,
  checkpointFor,
  isCheckpoint,
  validSynthesis,
} from './checkpoint';
export type { ContextCheckpoint, ContextSynthesis } from './checkpoint';
export { historyLimits, modelHistory } from './modelHistory';
export type { CodingModel, HistoryLimits, ModelHistoryWindow } from './modelHistory';
