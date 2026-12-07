// Single evidence-reference model (V-13/V-14/V-17/V-19; PLAN
// F11-T3/F11-T4, X-17): the classifier lives INSIDE this model —
// there is no second evidence type anywhere in verification.
// One ref carries command/exit/duration/bounded IO/proposal hash
// plus, for review passes, findings/verdict/explanation.
// Display sanitisation is the choke point here (G-55): OSC payloads
// dropped, secrets redacted before trace/evidence display or any
// model-bound text. Timeout is never rendered as failure or exit.

export type EvidenceKind = 'command' | 'check' | 'review' | 'preview' | 'terminal' | 'output';
export type EvidenceState = 'running' | 'success' | 'failure' | 'timeout' | 'denied' | 'unknown';

export interface ReviewFinding {
  severity: 'P0' | 'P1' | 'P2' | 'P3';
  confidence?: number | string;
  priority?: string;
  path?: string;
  line?: number;
}

export interface EvidenceInput {
  id: string;
  kind?: EvidenceKind;
  command?: string;
  exitCode?: number | null;
  durationMs?: number;
  startedAtMs?: number;
  finishedAtMs?: number;
  running?: boolean;
  timedOut?: boolean;
  state?: string;
  stdout?: string;
  stderr?: string;
  output?: string;
  proposalHash?: string;
  path?: string;
  review?: string | { findings?: unknown; overallVerdict?: unknown; overallExplanation?: unknown };
  ok?: boolean;
}

export interface EvidenceView {
  id: string;
  kind: EvidenceKind;
  command: string;
  state: EvidenceState;
  isFailure: boolean;
  exitCode: number | null;
  durationMs?: number;
  durationLabel?: string;
  timedOut: boolean;
  inputText: string;
  outputText: string;
  omittedChars: number;
  totalChars: number;
  proposalHash?: string;
  path?: string;
  findings: ReviewFinding[];
  overallVerdict?: string;
  overallExplanation?: string;
  startedAtMs?: number;
  finishedAtMs?: number;
}

export const MAX_TRACE_ROWS = 200;
export const INLINE_HEAD_CHARS = 800;
export const INLINE_TAIL_CHARS = 400;
export const INSPECTOR_HEAD_CHARS = 6000;
export const INSPECTOR_TAIL_CHARS = 3000;

/** OSC sequences (ESC ] … BEL/ST): payload dropped, OSC-8 label kept. */
export function stripOsc(text: string): string {
  return text.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '');
}

/** Plain-display sanitisation: OSC + CSI stripped, secrets redacted. */
export function sanitizeDisplayText(text: string): string {
  return redactSecrets(stripOsc(text).replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, ''));
}

const SYNTHETIC_PLACEHOLDER = /sk-REDACTED-\d{4}/g;
const SECRET_PATTERNS: RegExp[] = [
  /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----|$)/g,
  /\bsk-(?!REDACTED-\d{4})[A-Za-z0-9_-]{16,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/g,
  /\b(password|passwd|secret|token|api[_-]?key)\s*[:=]\s*\S+/gi,
  /(\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^/\s:@]+:)[^@\s]+@/gi,
];

/**
 * Secret redaction for trace/evidence/model-bound display
 * (defence in depth, not a boundary claim — G-55). Synthetic
 * placeholders (`sk-REDACTED-0001`-shaped) are kept recognisable.
 */
export function redactSecrets(text: string): string {
  const kept: string[] = [];
  const swapped = text.replace(SYNTHETIC_PLACEHOLDER, (m) => {
    kept.push(m);
    return `\u0000${kept.length - 1}\u0000`;
  });
  let out = swapped;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, (m, g1: string | undefined) => (g1 ? `${g1}=«redacted»` : '«redacted»'));
  }
  return out.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => kept[Number(i)] ?? '«redacted»');
}

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
  const m = Math.floor(ms / 60_000);
  const s = Math.round((ms % 60_000) / 1000);
  return `${m}m ${s}s`;
}

export interface BoundedText { text: string; omittedChars: number; totalChars: number }
/** Head+tail bound with an explicit omission count (never silent). */
export function boundText(text: string, headChars: number, tailChars: number): BoundedText {
  const totalChars = text.length;
  if (totalChars <= headChars + tailChars) return { text, omittedChars: 0, totalChars };
  const head = text.slice(0, headChars);
  const tail = text.slice(totalChars - tailChars);
  const omittedChars = totalChars - headChars - tailChars;
  return {
    text: `${head}\n… +${omittedChars} chars omitted …\n${tail}`,
    omittedChars,
    totalChars,
  };
}

const SEVERITIES = new Set(['P0', 'P1', 'P2', 'P3']);
function parseFindings(raw: unknown): ReviewFinding[] {
  if (!Array.isArray(raw)) return [];
  const out: ReviewFinding[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const f = item as Record<string, unknown>;
    if (typeof f.severity !== 'string' || !SEVERITIES.has(f.severity)) continue;
    const finding: ReviewFinding = { severity: f.severity as ReviewFinding['severity'] };
    if (typeof f.confidence === 'number' || typeof f.confidence === 'string') finding.confidence = f.confidence;
    if (typeof f.priority === 'string') finding.priority = f.priority;
    if (typeof f.path === 'string' && f.path !== '') finding.path = f.path;
    if (typeof f.line === 'number' && Number.isFinite(f.line)) finding.line = Math.floor(f.line);
    out.push(finding);
  }
  return out;
}

/**
 * Review evidence (V-17, R-13/A-05 field names): parsed JSON-first,
 * plain-text fallback. Malformed reviewer JSON degrades to plain-text
 * `overallExplanation` with zero invented findings — never silent
 * absence (B12).
 */
export function parseReviewEvidence(raw: unknown): {
  findings: ReviewFinding[]; overallVerdict?: string; overallExplanation?: string;
} {
  let obj: Record<string, unknown> | null = null;
  let plainText = '';
  if (typeof raw === 'string') {
    plainText = raw;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch { obj = null; }
  } else if (typeof raw === 'object' && raw !== null) {
    obj = raw as Record<string, unknown>;
  }
  if (obj !== null && ('findings' in obj || 'overallVerdict' in obj || 'overallExplanation' in obj)) {
    const verdict = typeof obj.overallVerdict === 'string' ? obj.overallVerdict : undefined;
    const explanation = typeof obj.overallExplanation === 'string'
      ? sanitizeDisplayText(obj.overallExplanation)
      : plainText !== ''
        ? sanitizeDisplayText(plainText) : undefined;
    return {
      findings: parseFindings(obj.findings),
      ...(verdict !== undefined ? { overallVerdict: verdict } : {}),
      ...(explanation !== undefined && explanation !== '' ? { overallExplanation: explanation } : {}),
    };
  }
  const explanation = sanitizeDisplayText(plainText);
  return {
    findings: [],
    ...(explanation.trim() !== '' ? { overallExplanation: explanation } : {}),
  };
}

/** Classify one record into the single evidence view (X-17). */
export function classifyEvidence(input: EvidenceInput, nowMs?: number): EvidenceView {
  const startedAtMs = input.startedAtMs;
  const finishedAtMs = input.finishedAtMs;
  const durationMs = typeof input.durationMs === 'number' ? input.durationMs
    : startedAtMs !== undefined && finishedAtMs !== undefined ? finishedAtMs - startedAtMs
    : startedAtMs !== undefined && nowMs !== undefined ? nowMs - startedAtMs
    : undefined;
  const timedOut = input.timedOut === true;
  const exitCode = typeof input.exitCode === 'number' ? input.exitCode : null;
  const denied = input.state === 'denied' || input.state === 'refused-denied' || input.state === 'forbidden';
  const running = input.running === true ||
    (startedAtMs !== undefined && finishedAtMs === undefined && exitCode === null && !timedOut);
  let state: EvidenceState;
  if (timedOut) state = 'timeout'; // timeout ≠ failure, ≠ exit (G-55)
  else if (denied) state = 'denied';
  else if (running) state = 'running';
  else if (exitCode !== null) state = exitCode === 0 ? 'success' : 'failure';
  else if (finishedAtMs !== undefined || input.ok === true) state = 'success';
  else if (input.ok === false || input.state === 'failed' || input.state === 'refused' || input.state === 'error') state = 'failure';
  else state = 'unknown';
  const rawOutput = [input.stdout, input.stderr, input.output].filter((s) => s !== undefined && s !== '').join('\n');
  const cleanOutput = sanitizeDisplayText(rawOutput);
  const bounded = boundText(cleanOutput, INLINE_HEAD_CHARS, INLINE_TAIL_CHARS);
  const command = sanitizeDisplayText(input.command ?? '');
  const review = input.review !== undefined
    ? parseReviewEvidence(input.review)
    : input.kind === 'review' ? parseReviewEvidence(input.output ?? '') : null;
  return {
    id: input.id,
    kind: input.kind ?? 'command',
    command,
    state,
    isFailure: state === 'failure' || state === 'denied',
    exitCode,
    ...(durationMs !== undefined ? { durationMs, durationLabel: formatDurationMs(durationMs) } : {}),
    timedOut,
    inputText: command,
    outputText: bounded.text,
    omittedChars: bounded.omittedChars,
    totalChars: bounded.totalChars,
    ...(input.proposalHash !== undefined ? { proposalHash: input.proposalHash } : {}),
    ...(input.path !== undefined ? { path: input.path } : {}),
    findings: review?.findings ?? [],
    ...(review?.overallVerdict !== undefined ? { overallVerdict: review.overallVerdict } : {}),
    ...(review?.overallExplanation !== undefined ? { overallExplanation: review.overallExplanation } : {}),
    ...(startedAtMs !== undefined ? { startedAtMs } : {}),
    ...(finishedAtMs !== undefined ? { finishedAtMs } : {}),
  };
}

export type TraceFilter = 'all' | 'commands' | 'failures';

/** Trace filtering (V-13): primary filter + case-insensitive text. */
export function filterEvidence(
  views: readonly EvidenceView[],
  opts: { filter: TraceFilter; query: string },
): EvidenceView[] {
  const q = opts.query.trim().toLowerCase();
  return views.filter((view) => {
    if (opts.filter === 'commands' && view.kind !== 'command' && view.kind !== 'check' && view.kind !== 'terminal') return false;
    if (opts.filter === 'failures' && !view.isFailure) return false;
    if (q === '') return true;
    const haystack = `${view.command}\n${view.outputText}\n${view.path ?? ''}\n${view.overallVerdict ?? ''}\n${view.overallExplanation ?? ''}`.toLowerCase();
    return haystack.includes(q);
  });
}

/** Bounded rendered window + explicit omitted count (G-56). */
export function windowTraceRows(
  views: readonly EvidenceView[], cap: number = MAX_TRACE_ROWS,
): { rows: EvidenceView[]; omitted: number } {
  if (views.length <= cap) return { rows: [...views], omitted: 0 };
  return { rows: views.slice(views.length - cap), omitted: views.length - cap };
}

export type EvidenceOpenAction =
  | { kind: 'file'; path: string }
  | { kind: 'none'; reason: string };

/**
 * Evidence open-action rules (V-14): only an explicit workspace path
 * opens through the files seam; the action never invents a target.
 */
export function evidenceOpenAction(view: EvidenceView): EvidenceOpenAction {
  if (view.path !== undefined && view.path !== '') return { kind: 'file', path: view.path };
  return { kind: 'none', reason: 'No workspace file is attached to this evidence row.' };
}

/** Outputs-section rows: media/file-producing refs of the current task. */
export function outputEvidence(views: readonly EvidenceView[]): EvidenceView[] {
  return views.filter((v) => v.kind === 'output' || v.path !== undefined);
}

/** Larger-cap inspector body (G-56: same card, larger caps). */
export function inspectorOutput(view: EvidenceView, rawOutput: string): BoundedText {
  return boundText(sanitizeDisplayText(rawOutput), INSPECTOR_HEAD_CHARS, INSPECTOR_TAIL_CHARS);
}
