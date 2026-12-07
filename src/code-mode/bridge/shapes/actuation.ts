// Actuation wire types (B-U3; PLAN F20, RP-U10/U11/U12 + RP-H8b),
// mirroring `src-tauri/src/code/actuation/**` field-for-field
// (single Rust source via `code/protocol.rs` re-exports). No new
// command strings (PLAN §1): browser/agent-PTY calls ride the
// ticket path only — see `ports/actuation.ts`. The browser action
// enum is CLOSED: `evaluate`/`run_code` and any hosted-T3 verb do
// not exist here (RCE-equivalent if ever added, separately
// approved; T3 rejected on free-tier cost, eng-12b).

/** Closed browser action verbs (RP-U10 verbatim list). */
export const BROWSER_ACTION_KINDS = [
  'navigate', 'click', 'type', 'fill', 'select', 'press', 'snapshot',
  'screenshot', 'console', 'network', 'tabs',
] as const;
export type BrowserActionKind = (typeof BROWSER_ACTION_KINDS)[number];

/** Closed action union (internally tagged `kind`, lowercase). */
export type BrowserAction =
  | { kind: 'navigate'; url: string }
  | { kind: 'click'; target: string }
  | { kind: 'type'; target: string; text: string }
  | { kind: 'fill'; target: string; value: string }
  | { kind: 'select'; target: string; value: string }
  | { kind: 'press'; key: string }
  | { kind: 'snapshot' }
  | { kind: 'screenshot' }
  | { kind: 'console' }
  | { kind: 'network' }
  | { kind: 'tabs' };

export function isBrowserActionKind(value: unknown): value is BrowserActionKind {
  return typeof value === 'string' && (BROWSER_ACTION_KINDS as readonly string[]).includes(value);
}

/**
 * Runtime closed-enum guard: unknown kinds (incl. `evaluate`,
 * `run_code`, `hosted`) parse to null — never to a JS-bearing
 * action. Field presence is the host's `deny_unknown_fields` job;
 * this guard owns the verb set.
 */
export function parseBrowserActionKind(
  value: unknown,
): BrowserActionKind | null {
  if (typeof value !== 'object' || value === null) return null;
  const kind = (value as Record<string, unknown>)['kind'];
  return isBrowserActionKind(kind) ? kind : null;
}

/** Per-host network approval key (RP-H8b): session-cached decisions. */
export interface HostApprovalKey {
  environment: string;
  protocol: string;
  host: string;
  port: number;
}

export type ApprovalDecision = 'allow' | 'deny';

/**
 * Build the approval key for a URL (host side mirrors this in
 * Rust). Credentials in the URL and non-http(s) schemes have NO
 * key (null) — they are refused, never approval-cached.
 */
export function hostApprovalKeyOf(
  rawUrl: string,
  environment: string,
): HostApprovalKey | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username !== '' || url.password !== '') return null;
  const port = url.port === ''
    ? (url.protocol === 'https:' ? 443 : 80)
    : Number(url.port);
  return {
    environment,
    protocol: url.protocol.replace(':', ''),
    host: url.hostname.toLowerCase(),
    port,
  };
}

/** Screenshot cost class (media mirror): unknown until priced. */
export type ScreenshotCostClass = 'included' | 'metered' | 'unknown';

/** A-10 caps (binding; host enforces at capture, bridge re-checks). */
export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
export const MAX_SCREENSHOT_LONG_EDGE_PX = 2560;
export const MAX_PER_TASK_SCREENSHOTS = 20;
/** Verbatim A-10 redaction note. */
export const SCREENSHOT_REDACTION_NOTE =
  'query strings and metadata removed at capture';

/**
 * Typed screenshot ref (B-U3 `{path,width,height,costClass}` plus
 * A-10/I2-6 facts). Carries no bytes and no page title.
 * `uploadId` is an optional additive bridge supply: only a ref
 * carrying one may become a turn attachment (STR-7/I2-6).
 */
export interface ScreenshotRef {
  path: string;
  width: number;
  height: number;
  costClass: ScreenshotCostClass;
  sizeBytes: number;
  taskId: string;
  uploadId?: string;
}

/**
 * Validate a ref against the named A-10 caps; returns cap names
 * violated (empty = valid). Oversize is refused by name.
 */
export function screenshotCapViolations(ref: ScreenshotRef): string[] {
  const violations: string[] = [];
  if (ref.sizeBytes > MAX_SCREENSHOT_BYTES) violations.push('screenshot-bytes-5mib');
  if (Math.max(ref.width, ref.height) > MAX_SCREENSHOT_LONG_EDGE_PX) {
    violations.push('screenshot-long-edge-2560px');
  }
  if (!Number.isFinite(ref.width) || !Number.isFinite(ref.height) || ref.width <= 0 || ref.height <= 0) {
    violations.push('screenshot-dimensions');
  }
  return violations;
}

/** Fixed agent-PTY size (RP-U12): no model resize exists. */
export const AGENT_PTY_COLS = 120;
export const AGENT_PTY_ROWS = 40;

/** Agent-PTY session ref (minted id+generation, run-bound). */
export interface AgentPtyRef {
  id: string;
  generation: number;
  account: string;
  project: string;
  run: string;
  cols: number;
  rows: number;
}

export function isFixedAgentPtySize(ref: Pick<AgentPtyRef, 'cols' | 'rows'>): boolean {
  return ref.cols === AGENT_PTY_COLS && ref.rows === AGENT_PTY_ROWS;
}

/** Readiness reasons (never claimed as exit; eng-11). */
export type ReadinessReason = 'timeout' | 'inferred_idle';

export type AgentPtyReadiness =
  | { state: 'Ready'; reason: ReadinessReason }
  | { state: 'Busy' }
  | { state: 'Exited'; exitCode: number | null };

/** One newest-relative retained-output page. */
export interface PageWindow {
  text: string;
  fromOffset: number;
  toOffset: number;
  truncatedBefore: boolean;
}

/** Agent-PTY snapshot (bridge mirror of Rust `AgentPtyInfo`). */
export interface AgentPtyInfo {
  session: AgentPtyRef;
  readiness?: ReadinessReason | null;
  exited: boolean;
  retainedBytes: number;
  consumedOffset: number;
}

export type InterruptOutcome = 'foreground-interrupted';

/** Ticket-path tool names (ports only; catalogue wiring is host-side). */
export const BROWSER_TOOL_NAME = 'browser_action';
export const AGENT_PTY_TOOL_NAMES = [
  'agent_pty_open',
  'agent_pty_send',
  'agent_pty_read',
  'agent_pty_interrupt',
  'agent_pty_close',
] as const;
export type AgentPtyToolName = (typeof AGENT_PTY_TOOL_NAMES)[number];

export function isAgentPtyToolName(value: string): value is AgentPtyToolName {
  return (AGENT_PTY_TOOL_NAMES as readonly string[]).includes(value);
}

/** `browser_action` tool output shape (host result mirror). */
export interface BrowserActionResult {
  action: string;
  ok: boolean;
  output?: unknown;
  error?: string;
  agentBadge: string;
}

/** V-12 gate mirror (BrowserGate.ts ids; host evaluates identically). */
export type GateId = 'g1' | 'g2' | 'g3' | 'g4' | 'g5' | 'g6' | 'g7';
export type GateVerdict = 'pass' | 'blocked' | 'unavailable-by-platform' | 'not-run';
export interface GateResult {
  id: GateId;
  verdict: GateVerdict;
  evidenceRef?: string;
  note: string;
}
export type ProbeLegState = 'pass' | 'fail' | 'unavailable-by-platform' | 'not-run';
export interface ProbeLegResult {
  id: string;
  state: ProbeLegState;
  evidenceRef: string;
  note: string;
}

/**
 * E2 estimator (pure mirror of Rust `estimate_tokens`): ceil of
 * UTF-8 bytes / 4 — the session MC-3 unknown-formula default,
 * always an estimate, never a provider-exact token count.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(new TextEncoder().encode(text).length / 4);
}

/** E2 tokens/page + throughput measurement over captured text. */
export function measurePage(
  text: string,
  actions: number,
  elapsedMs: number,
): { bytes: number; estimatedTokens: number; actionsPerMinute: number } {
  return {
    bytes: new TextEncoder().encode(text).length,
    estimatedTokens: estimateTokens(text),
    actionsPerMinute: elapsedMs === 0 ? 0 : Math.floor((actions * 60_000) / elapsedMs),
  };
}
