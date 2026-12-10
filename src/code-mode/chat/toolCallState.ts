// Six-state derivation for tool-call rows (UI-SPEC transcript
// grammar: queued / running / done / failed / cancelled /
// waiting-approval). Pure and honest: every state comes from a
// field the host actually wrote (`stat`, plus the two caller-known
// facts — the row is the latest tool row while the session is
// sending, or its callId is the host's pending approval). Rows
// with no usable evidence stay `unknown` instead of being dressed
// up as done.
import { parseStat } from './diffStat.ts';

export type ToolCallState =
  | 'queued'
  | 'running'
  | 'done'
  | 'failed'
  | 'cancelled'
  | 'approval'
  | 'unknown';

export interface ToolCallStateInput {
  stat?: string;
  verb?: string;
}

export interface ToolCallStateOptions {
  /** Row is the latest tool row while its session turn is sending. */
  running?: boolean;
  /** Row callId matches the host pending approval (ChatSurface). */
  pendingApproval?: boolean;
}

const APPROVAL_STATS = new Set(['waiting', 'needs approval', 'needs_approval', 'pending_approval', 'awaiting_approval', 'approval']);
const FAILED_STATS = new Set(['error', 'failed', 'failure']);
const CANCELLED_STATS = new Set(['cancelled', 'canceled']);
const QUEUED_STATS = new Set(['queued', 'pending']);
const RUNNING_STATS = new Set(['running', 'in_progress', 'active']);
const DONE_STATS = new Set(['done', 'completed', 'complete', 'success', 'ok']);

export function deriveToolCallState(
  input: ToolCallStateInput,
  opts: ToolCallStateOptions = {},
): ToolCallState {
  if (opts.pendingApproval) return 'approval';
  const stat = (input.stat ?? '').trim().toLowerCase();
  if (APPROVAL_STATS.has(stat)) return 'approval';
  if (FAILED_STATS.has(stat)) return 'failed';
  if (CANCELLED_STATS.has(stat)) return 'cancelled';
  if (QUEUED_STATS.has(stat)) return 'queued';
  if (RUNNING_STATS.has(stat)) return 'running';
  if (DONE_STATS.has(stat)) return 'done';
  // A numeric diff stat ("+88", "+6 -5") is written only for a
  // finished edit, so it evidences done even without a status word.
  const parsed = parseStat(input.stat);
  if (parsed && (parsed.add !== null || parsed.del !== null)) return 'done';
  if (opts.running) return 'running';
  return 'unknown';
}

const IRREGULAR_PAST = new Set(['ran', 'wrote', 'read', 'made', 'sent', 'found', 'built', 'spent']);

/**
 * Past-tense activity verbs ("Edited", "Ran", "Searched files")
 * render lighter grey than present/progressive ones ("Running",
 * "Exploring"), per the spec's narration grammar. First word only;
 * generic "-ed" plus the irregulars the host verbs use.
 */
export function isPastTenseVerb(verb: string): boolean {
  const first = verb.trim().toLowerCase().split(/[\s…]+/)[0] ?? '';
  if (first === '') return false;
  if (IRREGULAR_PAST.has(first)) return true;
  return /^[a-z]+ed$/.test(first);
}
