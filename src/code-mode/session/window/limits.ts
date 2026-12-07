// §D3 budget constants and effective-window derivation (session spec
// D3/D4, C6-1…C6-3/C6-7, MC-3). This module is the single home for
// every numeric budget constant; fixtures pin these values. Account
// profile only: the local constants below are the historical §D3
// record retained for cross-references under D-LOCAL=B (rejected) and
// must never gate the account path.

export const TRANSPORT_WIRE_BYTES = 148_000;
export const TRANSPORT_MAX_ENTRIES = 74;
export const TRANSPORT_PROMPT_BYTES = 60_000;

/** Historical local-only ceilings (rejected with D-LOCAL=B; do not build). */
export const LOCAL_TRANSPORT_WIRE_BYTES = 68_000;
export const LOCAL_TRANSPORT_MAX_ENTRIES = 54;
export const LOCAL_TRANSPORT_PROMPT_BYTES = 20_000;
export const LOCAL_REQUEST_CEILING_BYTES = 229_376;
export const LOCAL_RESPONSE_CEILING_BYTES = 2_097_152;
export const LOCAL_ALLOCATED_FALLBACK_TOKENS = 2_048;

export const OVERHEAD_FIXED_BYTES = 3_200;
export const WIRE_BYTES_PER_TOKEN = 3;
export const PROMPT_BYTES_FRACTION = 0.55;
export const USABLE_TOKENS_FRACTION = 0.95;
export const COMPACT_TOKENS_FRACTION = 0.9;
export const SOFT_TRIGGER_FRACTION = 0.8;
export const OUTPUT_RESERVE_DIVISOR = 4;
export const OUTPUT_RESERVE_MIN_TOKENS = 256;
export const OUTPUT_RESERVE_MAX_TOKENS = 8_192;

export const ANCHOR_MAX_BYTES = 2_000;
export const ANCHOR_SUBCAP_FRACTION = 0.07;
export const CHECKPOINT_SECTION_MAX_BYTES = 8_500;
export const CHECKPOINT_MAX_SECTIONS = 4;
export const CHECKPOINT_TOTAL_MAX_BYTES = 34_000;
export const CHECKPOINT_SUBCAP_FRACTION = 0.18;
export const PRUNE_BUDGET_FRACTION = 0.25;

export const TOOL_RESULT_CAP_BYTES = 16 * 1024;
export const LIVE_OUTPUT_TAIL_CAP_BYTES = 32 * 1024;
export const LIVE_CHUNK_CAP_BYTES = 8 * 1024;
export const TOOL_ARGUMENT_CAP_BYTES = 32 * 1024;
export const MAX_DELTA_BYTES = 256 * 1024;
export const COALESCE_BYTES = 4_096;
export const ACCOUNT_STREAM_CAP_BYTES = 4 * 1024 * 1024;

export const SYNTHESIS_MIN_WIRE_BYTES = 10_000;
export const SYNTHESIS_TIMEOUT_MS = 18_000;
export const SYNTHESIS_EVERY_ARCHIVED_TURNS = 20;
export const SYNTHESIS_MAX_BYTES = 4_200;
export const EVIDENCE_CAP_MIN_BYTES = 2_048;
export const EVIDENCE_CAP_MAX_BYTES = 8_192;
export const EVIDENCE_WIRE_DIVISOR = 4;
export const SYNTHESIS_PURPOSE = 'code-synthesis';

export const PLAN_CLIP_CHARS = 10_000;
export const MAX_ROUNDS = 24;
export const CALL_LIMIT = 320;

/** MC-3 estimator defaults (catalog wave consumes; flagged estimates). */
export const UNKNOWN_MEDIA_TOKENS_DIVISOR = 4;
export const PDF_NATIVE_ESTIMATED_TOKENS_PER_PAGE = 2_000;

/** §D2a budget string (normative literal, pinned by fixtures). */
export const LATEST_STEP_TOO_LARGE =
  'The latest step is too large for the context budget.';

/** Structural window facts; the catalog `CodingModel` satisfies this. */
export interface WindowFacts {
  codingInputTokens?: number;
  maxContextWindow?: number;
  contextWindow?: number;
  maxOutputTokens?: number;
}

export interface FramingBytes {
  sourceBytes: number;
  directoryBytes: number;
}

export interface EffectiveBudgets {
  wireBytes: number;
  promptBytes: number;
  overheadBytes: number;
  usableTokens: number | null;
  compactTokens: number | null;
  outputReserveTokens: number | null;
  tokenSource: 'codingInputTokens' | 'derivedWindow' | 'transportFallback';
  maxEntries: number;
}

function positiveFinite(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

function nonNegativeFinite(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function outputReserveTokens(
  resolvedWindow: number,
  maxOutputTokens?: number,
): number {
  const stated = positiveFinite(maxOutputTokens);
  if (stated !== undefined) return Math.floor(stated);
  const quarter = Math.floor(resolvedWindow / OUTPUT_RESERVE_DIVISOR);
  return Math.min(
    OUTPUT_RESERVE_MAX_TOKENS,
    Math.max(OUTPUT_RESERVE_MIN_TOKENS, quarter),
  );
}

/**
 * Token-derived budgets only ever scale down from the transport
 * ceiling (Math.min semantics). Absent `codingInputTokens` with a
 * present window derives the conservative guard (95% derate minus
 * reserve); the transport fallback is used only with no window facts.
 */
export function deriveEffectiveBudgets(
  facts: WindowFacts,
  framing: FramingBytes,
): EffectiveBudgets {
  const overheadBytes =
    OVERHEAD_FIXED_BYTES +
    nonNegativeFinite(framing.sourceBytes) +
    nonNegativeFinite(framing.directoryBytes);
  const coding = positiveFinite(facts.codingInputTokens);
  let wireBytes: number;
  let usableTokens: number | null = null;
  let compactTokens: number | null = null;
  let reserve: number | null = null;
  let tokenSource: EffectiveBudgets['tokenSource'];
  if (coding !== undefined) {
    tokenSource = 'codingInputTokens';
    usableTokens = Math.floor(coding);
    compactTokens = Math.floor(compactFor(coding));
    wireBytes = Math.max(
      0,
      Math.floor(coding * WIRE_BYTES_PER_TOKEN - overheadBytes),
    );
  } else {
    const resolved =
      positiveFinite(facts.maxContextWindow) ??
      positiveFinite(facts.contextWindow);
    if (resolved !== undefined) {
      tokenSource = 'derivedWindow';
      reserve = outputReserveTokens(resolved, facts.maxOutputTokens);
      usableTokens = Math.max(
        0,
        Math.floor(USABLE_TOKENS_FRACTION * resolved) - reserve,
      );
      compactTokens = Math.floor(compactFor(resolved));
      wireBytes = Math.max(
        0,
        Math.floor(usableTokens * WIRE_BYTES_PER_TOKEN - overheadBytes),
      );
    } else {
      tokenSource = 'transportFallback';
      wireBytes = TRANSPORT_WIRE_BYTES;
    }
  }
  wireBytes = Math.min(TRANSPORT_WIRE_BYTES, wireBytes);
  return {
    wireBytes,
    promptBytes: Math.min(
      TRANSPORT_PROMPT_BYTES,
      Math.floor(PROMPT_BYTES_FRACTION * wireBytes),
    ),
    overheadBytes,
    usableTokens,
    compactTokens,
    outputReserveTokens: reserve,
    tokenSource,
    maxEntries: TRANSPORT_MAX_ENTRIES,
  };
}

function compactFor(resolved: number): number {
  return COMPACT_TOKENS_FRACTION * resolved;
}

export function softTriggerBytes(wireBytes: number): number {
  return Math.floor(SOFT_TRIGGER_FRACTION * wireBytes);
}

export function anchorCapBytes(wireBytes: number): number {
  return Math.min(
    ANCHOR_MAX_BYTES,
    Math.floor(ANCHOR_SUBCAP_FRACTION * wireBytes),
  );
}

export function checkpointArchiveCapBytes(wireBytes: number): number {
  return Math.min(
    CHECKPOINT_TOTAL_MAX_BYTES,
    Math.floor(CHECKPOINT_SUBCAP_FRACTION * wireBytes),
  );
}

export function evidenceCapBytes(wireBytes: number): number {
  return Math.min(
    EVIDENCE_CAP_MAX_BYTES,
    Math.max(
      EVIDENCE_CAP_MIN_BYTES,
      Math.floor(wireBytes / EVIDENCE_WIRE_DIVISOR),
    ),
  );
}

/** Prune budget: smaller of 25% of wire budget and the shortfall. */
export function pruneBudgetBytes(
  wireBytes: number,
  headroomShortfallBytes: number,
): number {
  return Math.min(
    Math.floor(PRUNE_BUDGET_FRACTION * wireBytes),
    Math.max(0, Math.floor(headroomShortfallBytes)),
  );
}

/** MC-3 unknown-formula media estimate: ceil(bytes / 4), always flagged. */
export function estimateUnknownMediaTokens(bytes: number): number {
  return Math.ceil(nonNegativeFinite(bytes) / UNKNOWN_MEDIA_TOKENS_DIVISOR);
}

export function estimatePdfTokens(facts: {
  mode: 'native' | 'extract-only' | 'unknown';
  pages: number;
  derivedTextBytes?: number;
}): number {
  if (facts.mode === 'extract-only') {
    return estimateUnknownMediaTokens(facts.derivedTextBytes ?? 0);
  }
  if (facts.mode === 'native') {
    return (
      Math.floor(nonNegativeFinite(facts.pages)) *
      PDF_NATIVE_ESTIMATED_TOKENS_PER_PAGE
    );
  }
  return 0;
}
