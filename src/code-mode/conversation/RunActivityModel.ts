// RunActivityLine model (E10/E11/E12/E14; errors-owned rendering,
// shell S-26 slot / conversation G-47 contract). ONE derivation from
// session facts — `(busy, liveTool.state, approvals)` — into the line
// the component renders; the session owns the facts and this module
// owns no session state. Precedence: action-required (approval) beats
// running (E11), and the `(elapsed • stop hint)` segment is pinned
// before any background summary or hook text, so it can never be
// truncated away. The word for stale work is only "no output for Ns"
// — never a claim that work is stuck (E12).

export type RunActivityState =
  | 'idle' | 'preparing' | 'running' | 'awaiting-approval' | 'retrying' | 'stopping';

export const RUN_ACTIVITY_TICK_MS = 1000;
/** Default stop-hint wording named by the G-47 contract example. */
export const DEFAULT_STOP_HINT = 'esc to interrupt';
/** U8 example threshold: past 30 s without output, say so honestly. */
export const NO_OUTPUT_AFTER_MS = 30_000;

export interface RunActivityFacts {
  busy: boolean;
  /** Stop requested but the run has not settled yet (E14): never claim stopped. */
  stopping?: boolean;
  /** Pending approvals; > 0 overrides every running verb (action-required > running). */
  approvalsPending?: number;
  /** Raw live-tool state from the session feed (`pending` ⇒ preparing). */
  liveToolState?: string;
  /** Session-derived verb phrase for the live tool (single-lined here, never hand-set copy). */
  liveToolSummary?: string;
  startedAtMs?: number;
  /** Last stream/tool output the session observed; drives the stale readout. */
  lastOutputAtMs?: number;
  /** Background-work summary — truncated away before the pinned segment. */
  backgroundSummary?: string;
  /** Hook/status text — lowest truncation priority of the extras. */
  hookText?: string;
  /** Transport retry in flight (E9): cause + attempt named, never silence. */
  retrying?: { attempt: number; maxAttempts: number; causeClass?: string } | null;
  /** Override the stop hint; an explicit empty string suppresses it. */
  stopHint?: string;
  /** Past this silence the line names "no output for Ns" (default 30 s). */
  staleAfterMs?: number;
  /** Character budget for extras; the pinned core segment is never cut. */
  maxChars?: number;
  /** Fixed clock for tests/fixtures; the component ticks only while active. */
  nowMs: number;
}

export interface RunActivityView {
  visible: boolean;
  state: RunActivityState;
  /** `data-state` value; motion applies to `running` rows only (E11). */
  dataState: RunActivityState;
  /** Derived verb phrase (plus the stale suffix when stale). */
  text: string;
  /** Pinned ` (<elapsed> • <stop hint>)` segment; empty when idle. */
  segment: string;
  /** Appended extras that fit the budget, in priority order, each ` · `-prefixed. */
  extras: string;
  /** Full rendered line: `text + segment + extras`. */
  line: string;
  elapsedMs: number;
  elapsedLabel: string;
  hint: string | null;
  stale: boolean;
  noOutputMs?: number;
  truncatedParts: Array<'background' | 'hook'>;
}

/** `0s` / `1m 05s` / `1h 00m 00s` (E10 pinned formats; floors, never rounds up). */
export function formatElapsed(ms: number): string {
  const totalSeconds = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
  if (totalSeconds < 60) return `${totalSeconds}s`;
  if (totalSeconds < 3600) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = String(totalSeconds % 60).padStart(2, '0');
    return `${minutes}m ${seconds}s`;
  }
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${hours}h ${minutes}m ${seconds}s`;
}

/** Collapse stored text to one line; empty/whitespace becomes undefined. */
export function singleLine(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  const cleaned = text.replace(/\s+/g, ' ').trim();
  return cleaned === '' ? undefined : cleaned;
}

/** The 1 s tick runs only while a run is active — never while idle (E10/G-47). */
export function runActivityShouldTick(
  facts: Pick<RunActivityFacts, 'busy' | 'stopping' | 'approvalsPending'>,
): boolean {
  return facts.busy === true || facts.stopping === true
    || (facts.approvalsPending ?? 0) > 0;
}

function hintFor(facts: RunActivityFacts): string | null {
  if (facts.stopHint === undefined) return DEFAULT_STOP_HINT;
  return singleLine(facts.stopHint) ?? null;
}

function retryText(retrying: NonNullable<RunActivityFacts['retrying']>): string {
  const cause = singleLine(retrying.causeClass);
  const head = cause ? `Reconnecting (${cause})…` : 'Reconnecting…';
  const attempt = Math.max(1, Math.floor(retrying.attempt));
  return retrying.maxAttempts > 0 ? `${head} ${attempt}/${retrying.maxAttempts}` : head;
}

function idleView(elapsedMs: number): RunActivityView {
  return {
    visible: false, state: 'idle', dataState: 'idle', text: '', segment: '',
    extras: '', line: '', elapsedMs, elapsedLabel: formatElapsed(elapsedMs),
    hint: null, stale: false, truncatedParts: [],
  };
}

export function deriveRunActivity(facts: RunActivityFacts): RunActivityView {
  const now = Number.isFinite(facts.nowMs) ? facts.nowMs : 0;
  const elapsedMs = facts.startedAtMs !== undefined && Number.isFinite(facts.startedAtMs)
    ? Math.max(0, now - facts.startedAtMs) : 0;
  const elapsedLabel = formatElapsed(elapsedMs);
  if (!runActivityShouldTick(facts)) return idleView(elapsedMs);

  let state: RunActivityState;
  let text: string;
  let hint: string | null;
  const approvals = facts.approvalsPending ?? 0;
  if (approvals > 0) {
    // Action-required beats running; Esc here skips the approval, so no interrupt hint.
    state = 'awaiting-approval';
    text = 'Waiting for your approval';
    hint = null;
  } else if (facts.stopping === true) {
    // Requested-but-not-settled: claim nothing stronger than stopping (E14).
    state = 'stopping';
    text = 'Stopping…';
    hint = null;
  } else if (facts.retrying !== null && facts.retrying !== undefined) {
    state = 'retrying';
    text = retryText(facts.retrying);
    hint = hintFor(facts);
  } else if (
    facts.liveToolState === 'pending' || facts.liveToolState === 'preparing'
    || facts.liveToolState === 'queued'
  ) {
    state = 'preparing';
    text = singleLine(facts.liveToolSummary) ?? 'Preparing…';
    hint = hintFor(facts);
  } else {
    state = 'running';
    text = singleLine(facts.liveToolSummary) ?? 'Working';
    hint = hintFor(facts);
  }

  // E12 stale phrasing on running work only: silence duration, never a verdict.
  let stale = false;
  let noOutputMs: number | undefined;
  if (
    state === 'running' && facts.lastOutputAtMs !== undefined
    && Number.isFinite(facts.lastOutputAtMs)
  ) {
    const silence = now - facts.lastOutputAtMs;
    const threshold = facts.staleAfterMs !== undefined && Number.isFinite(facts.staleAfterMs)
      && facts.staleAfterMs >= 0 ? facts.staleAfterMs : NO_OUTPUT_AFTER_MS;
    if (silence > threshold) {
      stale = true;
      noOutputMs = silence;
      text = `${text} · no output for ${formatElapsed(silence)}`;
    }
  }

  const segment = hint ? ` (${elapsedLabel} • ${hint})` : ` (${elapsedLabel})`;
  const core = `${text}${segment}`;

  // Truncation priority: pinned segment > background summary > hook text.
  const maxChars = facts.maxChars !== undefined && Number.isFinite(facts.maxChars)
    ? facts.maxChars : Number.POSITIVE_INFINITY;
  const truncatedParts: RunActivityView['truncatedParts'] = [];
  let line = core;
  let extras = '';
  const candidates: Array<{ key: 'background' | 'hook'; value?: string }> = [
    { key: 'background', value: facts.backgroundSummary },
    { key: 'hook', value: facts.hookText },
  ];
  for (const candidate of candidates) {
    const part = singleLine(candidate.value);
    if (!part) continue;
    const joined = `${line} · ${part}`;
    if (joined.length <= maxChars) {
      extras += ` · ${part}`;
      line = joined;
    } else {
      truncatedParts.push(candidate.key);
    }
  }

  return {
    visible: true, state, dataState: state, text, segment, extras, line,
    elapsedMs, elapsedLabel, hint, stale,
    ...(noOutputMs !== undefined ? { noOutputMs } : {}),
    truncatedParts,
  };
}

/**
 * E11 motion: animation on `data-state="running"` rows only, with the
 * OS reduced-motion setting as the sole authority (no in-app toggle).
 * Under `prefers-reduced-motion: reduce` the running row is static.
 */
export const RUN_ACTIVITY_CSS = [
  '.cm-run-activity{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;min-width:0;color:var(--cm-text-muted,#5c6470);font-size:var(--cm-font-size-sm,12px)}',
  '.cm-run-activity[data-state="running"]{animation:cm-run-activity-pulse 1.6s ease-in-out infinite alternate}',
  '.cm-run-activity-segment{font-weight:700;color:var(--cm-text,#1c1f24)}',
  '@keyframes cm-run-activity-pulse{from{opacity:1}to{opacity:.55}}',
  '@media (prefers-reduced-motion: reduce){.cm-run-activity[data-state="running"]{animation:none}}',
].join('\n');
