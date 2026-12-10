// Exact mirror of the errors-observability E1 coded-error contract
// (F14a; docs/decisions/2026-12-06-api-error-contract.md). Bridge
// defines NO second taxonomy: the code/phase unions and the user
// text renderings are the runtime `events.ts` values re-exported
// here, so drift is a compile error, not a silent divergence.
// `willRetry` is a TS-side verdict field on the surfaced fault
// (X-04) — never a wire field. Local codes are rejected/absent
// under D-LOCAL=B. Diagnostics carry message strings only (B-S7):
// no headers, credentials, bodies, or tool arguments cross here.

import {
  capMessage,
  formatTransportError,
  type ErrorCode,
  type Phase,
} from '../../runtime/events.ts';

/** E1 code union, mirrored exactly (single source: runtime/events.ts). */
export type BridgeErrorCode = ErrorCode;

/** E1 phase union, mirrored exactly. */
export type BridgePhase = Phase;

export { formatTransportError };

/** The 10 E1 codes in contract order (fixture-checked against E1). */
export const BRIDGE_ERROR_CODES: readonly BridgeErrorCode[] = [
  'connect',
  'timeout',
  'http-status',
  'stream-interrupted',
  'cancelled',
  'auth-denied',
  'sandbox',
  'capability-denied',
  'cold-start-html',
  'unknown',
];

/**
 * Retired uppercase d1 display keys, each mapped to exactly one E1
 * code (B-E1). These are TS display keys only — never wire values.
 */
const RETIRED_DISPLAY_KEYS: Readonly<Record<string, BridgeErrorCode>> = {
  MODEL_UNAVAILABLE: 'connect',
  NO_TOOL_SUPPORT: 'capability-denied',
  CONTEXT_EXCEEDED: 'unknown',
  LOCAL_UNREACHABLE: 'connect',
};

/**
 * Normalise any code string to the E1 union: exact E1 spellings pass
 * through, retired display keys map via the table, and every other
 * string (unknown Rust strings included) becomes generic `unknown`
 * without leaking the raw value into user text (A-10).
 */
export function normalizeBridgeErrorCode(raw: string): BridgeErrorCode {
  if ((BRIDGE_ERROR_CODES as readonly string[]).includes(raw)) {
    return raw as BridgeErrorCode;
  }
  return RETIRED_DISPLAY_KEYS[raw] ?? 'unknown';
}

/** Wire-shaped error payload (the additive E1 error fields). */
export interface BridgeFaultWire {
  code: string;
  phase: string;
  status?: number;
  retryAfterMs?: number;
  message?: string;
}

/**
 * Surfaced fault: E1 code/phase plus the TS-side `willRetry` verdict
 * and user text formatted from `code` (never from Rust prose).
 */
export interface BridgeFault {
  code: BridgeErrorCode;
  phase: BridgePhase;
  status?: number;
  retryAfterMs?: number;
  willRetry: boolean;
  message: string;
  /** Capped (2 KiB) wire prose for diagnostics only; never shown. */
  wireMessage: string;
}

const PHASES: readonly BridgePhase[] = ['connect', 'status', 'stream'];

/**
 * Adapt a wire error payload to a surfaced fault. Unknown phases
 * coerce to `connect` (pre-status is the safe classification) and
 * unknown codes to `unknown`; `willRetry` comes only from the
 * caller's TS-side retry verdict, never from the wire (X-04).
 * Capability-fetch failures surface the same way (B-E2): observable
 * through the message/code here, with no wrapper shape change.
 */
export function toBridgeFault(wire: BridgeFaultWire, willRetry: boolean): BridgeFault {
  const code = normalizeBridgeErrorCode(wire.code);
  const phase = (PHASES as readonly string[]).includes(wire.phase)
    ? (wire.phase as BridgePhase)
    : 'connect';
  return {
    code,
    phase,
    status: wire.status,
    retryAfterMs: wire.retryAfterMs,
    willRetry,
    message: formatTransportError(code, wire.status),
    wireMessage: capMessage(wire.message ?? ''),
  };
}

/**
 * Classify a rejected Tauri command error. Agent/code commands return
 * `Err(String)` prose rather than the E1 wire payload, so callers need a
 * single place that maps that prose into the same taxonomy without
 * leaking it into user-facing text (the prose stays in `wireMessage`).
 * This is a presentation-side classification, not a second taxonomy.
 */
export function fromCommandError(error: unknown): BridgeFault {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  let code: BridgeErrorCode = 'unknown';
  if (lower.includes('cancel')) code = 'cancelled';
  else if (lower.includes('sandbox') || lower.includes('forbidden') || lower.includes('policy')) code = 'sandbox';
  else if (lower.includes('capability') || lower.includes('permission') || lower.includes('not allowed')) code = 'capability-denied';
  else if (lower.includes('auth') || lower.includes('unauthor') || lower.includes('sign in')) code = 'auth-denied';
  else if (lower.includes('timed out') || lower.includes('timeout')) code = 'timeout';
  else if (lower.includes('connect') || lower.includes('network') || lower.includes('unreachable')) code = 'connect';
  return {
    code,
    phase: 'connect',
    willRetry: false,
    message: formatTransportError(code),
    wireMessage: capMessage(raw),
  };
}
