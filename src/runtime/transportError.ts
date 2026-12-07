// TransportError construction/normalization helpers shared by
// request.ts (split out to keep request.ts within budget). The E1
// taxonomy itself lives in events.ts; the retry verdict lives in
// retry.ts. This module only adapts wire/abort outcomes into
// TransportError values and records them once per attempt.

import { recordTransportFailure } from './diagnostics';
import { terminalStateFor, TransportError, type ErrorCode, type Phase } from './events';

export interface AttemptContext {
  logicalId: string;
  attemptId: string;
  /** 0-based attempt index within the logical request. */
  attempt: number;
}

export interface AttemptState {
  /** E2 gate input: set on the first chunk event of this attempt. */
  seenChunk: boolean;
  statusSeen: boolean;
  /** Single-notify guard (E3): one ring record per attempt. */
  notified: boolean;
}

export interface FailureInfo {
  code: ErrorCode;
  phase: Phase;
  status?: number;
  retryAfterMs?: number;
}

export function recordAttemptFailure(
  ctx: AttemptContext,
  path: string,
  failure: FailureInfo,
  willRetry: boolean,
  outcome?: 'recovered' | 'terminal',
  delayMs?: number,
): void {
  recordTransportFailure({
    logicalId: ctx.logicalId,
    attemptId: ctx.attemptId,
    path,
    code: failure.code,
    status: failure.status,
    attempt: ctx.attempt + 1,
    phase: failure.phase,
    willRetry,
    outcome,
    delayMs,
  });
}

export function normalizeTransportError(
  error: unknown,
  state: AttemptState,
  ctx: AttemptContext,
  signal?: AbortSignal,
): TransportError {
  const aborted = !!signal?.aborted;
  if (error instanceof TransportError) {
    error.terminalState = terminalStateFor({
      code: error.code,
      phase: error.phase,
      seenChunk: state.seenChunk,
      aborted,
    });
    return error;
  }
  const name = (error as { name?: string } | null)?.name;
  const wireMessage = error instanceof Error ? error.message : String(error);
  const base = {
    wireMessage,
    attempt: ctx.attempt,
    logicalId: ctx.logicalId,
    attemptId: ctx.attemptId,
    seenChunk: state.seenChunk,
    aborted,
  };
  if (name === 'AbortError' || aborted) {
    return new TransportError({ ...base, code: 'cancelled', phase: 'connect', aborted: true });
  }
  return new TransportError({ ...base, code: 'unknown', phase: 'connect' });
}
