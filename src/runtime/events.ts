// Mirrors src-tauri/src/api/events.rs::ApiEvent (E1 single taxonomy,
// docs/decisions/2026-12-06-api-error-contract.md). The wire error
// carries {code, phase, status?, retryAfterMs?}; `willRetry` is a
// TS-side verdict computed by the retry table (retry.ts) and carried
// on TransportError -- never a wire field (X-04). User text is
// formatted here from `code`, never from Rust prose.

export type ErrorCode =
  | 'connect'
  | 'timeout'
  | 'http-status'
  | 'stream-interrupted'
  | 'cancelled'
  | 'auth-denied'
  | 'sandbox'
  | 'capability-denied'
  | 'cold-start-html'
  | 'unknown';

export type Phase = 'connect' | 'status' | 'stream';

// Mirrors src-tauri/src/api/events.rs::ApiEvent.
export type ApiEvent =
  | { type: 'status'; status: number; statusText: string; headers: [string, string][] }
  | { type: 'chunk'; data: string }
  | { type: 'end' }
  | {
      type: 'error';
      code: ErrorCode;
      message: string;
      phase: Phase;
      status?: number;
      retryAfterMs?: number;
    };

export interface Status {
  status: number;
  statusText: string;
  headers: [string, string][];
}

/// E5 terminal-state honesty: `failed` (ran, errored), `interrupted`
/// (cancelled or broken mid-stream; partial output kept and shown as
/// partial), `outcome-unknown` (sent, no response seen).
export type TerminalState = 'failed' | 'interrupted' | 'outcome-unknown';

export function terminalStateFor(facts: {
  code: ErrorCode;
  phase: Phase;
  seenChunk: boolean;
  aborted: boolean;
}): TerminalState {
  if (facts.aborted || facts.code === 'cancelled' || facts.seenChunk) return 'interrupted';
  if (facts.phase === 'connect') return 'outcome-unknown';
  return 'failed';
}

/// Wire `message` cap (E1/E8): 2 KiB, mirrored defensively in TS.
export const MESSAGE_CAP_BYTES = 2048;

const encoder = new TextEncoder();

export function capMessage(message: string): string {
  if (encoder.encode(message).length <= MESSAGE_CAP_BYTES) return message;
  let bytes = 0;
  let out = '';
  for (const char of message) {
    const width = encoder.encode(char).length;
    if (bytes + width > MESSAGE_CAP_BYTES) break;
    bytes += width;
    out += char;
  }
  return out;
}

/// User-facing text keyed on `code` only (E1/E9: cause + remedy).
/// Rust prose is retained on TransportError.wireMessage, never shown.
export function formatTransportError(code: ErrorCode, status?: number): string {
  switch (code) {
    case 'connect':
      return 'Could not reach the server. Check your connection and try again.';
    case 'timeout':
      return 'The request timed out. Try again.';
    case 'http-status':
      return status !== undefined
        ? `The server returned an error (${status}). Try again.`
        : 'The server returned an error. Try again.';
    case 'stream-interrupted':
      return 'The connection broke while receiving the response. Try again.';
    case 'cancelled':
      return 'Request cancelled.';
    case 'auth-denied':
      return 'Not signed in or access denied. Sign in and try again.';
    case 'sandbox':
      return 'The sandbox is unavailable. Try again later.';
    case 'capability-denied':
      return 'This action was denied by the app. Try again.';
    case 'cold-start-html':
      return 'The server is waking up. Try again in a moment.';
    case 'unknown':
      return 'Something went wrong. Try again.';
  }
}

export interface TransportErrorInit {
  code: ErrorCode;
  phase: Phase;
  wireMessage: string;
  status?: number;
  retryAfterMs?: number;
  attempt: number;
  logicalId: string;
  attemptId: string;
  aborted?: boolean;
  seenChunk?: boolean;
}

/// A classified transport failure. `willRetry` is filled in by the
/// retry table in request.ts before the error is recorded or thrown;
/// it is never present on the Rust wire.
export class TransportError extends Error {
  readonly code: ErrorCode;
  readonly phase: Phase;
  readonly status?: number;
  readonly retryAfterMs?: number;
  readonly wireMessage: string;
  readonly logicalId: string;
  readonly attemptId: string;
  attempt: number;
  willRetry: boolean;
  terminalState: TerminalState;

  constructor(init: TransportErrorInit) {
    super(formatTransportError(init.code, init.status));
    this.name = 'TransportError';
    this.code = init.code;
    this.phase = init.phase;
    this.status = init.status;
    this.retryAfterMs = init.retryAfterMs;
    this.wireMessage = capMessage(init.wireMessage);
    this.logicalId = init.logicalId;
    this.attemptId = init.attemptId;
    this.attempt = init.attempt;
    this.willRetry = false;
    this.terminalState = terminalStateFor({
      code: init.code,
      phase: init.phase,
      seenChunk: init.seenChunk ?? false,
      aborted: init.aborted ?? false,
    });
  }
}

/// E15 scoped banner (type created in Folder 14a; the single renderer
/// `BannerStack.tsx` lands in Folder 14b -- X-13). Data only: no
/// callbacks in store state. `scope` names the owning surface
/// (e.g. 'readiness', 'global', a pane id); shell maps `actionId` to
/// its handler registry.
export interface BannerRetryAction {
  label: string;
  actionId: string;
}

export interface Banner {
  id: string;
  scope: string;
  message: string;
  retryAction?: BannerRetryAction;
  dismissible: boolean;
}

export function abortError(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException('Request cancelled', 'AbortError');
}
