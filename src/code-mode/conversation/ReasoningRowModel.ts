// Reasoning-row pure model (C-30). Producer shape note (spec
// conflict, reported not papered over): conversation spec C-30
// describes `reasoning?: {summary, text?, state}` while the LANDED
// bridge B-C15 field is `reasoning?: string` (per-turn
// reasoning/effort echo on Turn, shapes/session.ts). This model
// accepts BOTH, verbatim: a string is plain reasoning text (first
// line = collapsed summary, last line = latest while running,
// full string = expandable plain text); an object uses its own
// summary/text/state. Absent/empty = no row, ever; reasoning text
// is never appended to assistant content by this surface.
// Visibility (show/hide rows) is a display preference independent
// of reasoning-effort selection (C-50) — modelled as an explicit
// `visible` gate here, touching no effort state.

export interface ReasoningContent {
  summary?: string;
  text?: string;
  state?: 'running' | 'done';
}

export type ReasoningInput = string | ReasoningContent | null | undefined;

export interface NormalizedReasoning {
  /** Collapsed summary: explicit summary, else the first line. */
  summary: string;
  /** Full plain text shown on expand. */
  fullText: string;
  /** Last non-empty line (auto-scrolled latest line while running). */
  latestLine: string;
  state: 'running' | 'done';
}

function linesOf(text: string): string[] {
  return text.split('\n').map((l) => l.trim()).filter((l) => l !== '');
}

/**
 * Normalise a Turn.reasoning value (or spec object) for the row.
 * Returns null when there is nothing honest to show: absent,
 * empty/whitespace-only, or rows hidden by the visibility toggle.
 */
export function normalizeReasoning(
  input: ReasoningInput,
  opts: { running?: boolean; visible?: boolean } = {},
): NormalizedReasoning | null {
  if (opts.visible === false) return null;
  if (input === null || input === undefined) return null;
  let summary = '';
  let fullText = '';
  let state: 'running' | 'done' = opts.running === true ? 'running' : 'done';
  if (typeof input === 'string') {
    fullText = input;
  } else if (typeof input === 'object') {
    fullText = typeof input.text === 'string' ? input.text : '';
    summary = typeof input.summary === 'string' ? input.summary.trim() : '';
    if (input.state === 'running' || input.state === 'done') state = input.state;
  } else {
    return null;
  }
  const lines = linesOf(fullText);
  if (summary === '') summary = lines[0] ?? '';
  if (summary === '' && lines.length === 0) return null;
  if (fullText.trim() === '') fullText = summary;
  return {
    summary, fullText,
    latestLine: lines[lines.length - 1] ?? summary,
    state,
  };
}

/** Collapsed-row text: latest line while running, summary when done. */
export function collapsedReasoningText(normalized: NormalizedReasoning): string {
  return normalized.state === 'running' ? normalized.latestLine : normalized.summary;
}
