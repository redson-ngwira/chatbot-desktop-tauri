// Live-tool event fold (coordinator `onLiveTool` contract):
// `{callId, name, args, phase:'prepared'|'running'|'settled',
// output?}` → the `LiveToolCall` rows Timeline already renders in
// its live tail. Pure and order-preserving: a later phase for the
// same callId updates that row in place (prepared → running →
// settled), never duplicating it; committed steps dedupe against
// these rows downstream (`liveCallsOutsideSteps`). Args become a
// sanitised preview string: secret-looking values are redacted
// before the describers see them, so a live row can never leak a
// token into the transcript preview.

import type { LiveToolCall } from './steps.ts';

export type LiveToolPhase = 'prepared' | 'running' | 'settled';

export interface LiveToolEvent {
  callId: string;
  name: string;
  /** Landed producer shape (`args: unknown`, already capped and
   *  sanitised session-side); `unknown` here and redacted again
   *  for the preview so neither spelling leaks a secret. */
  args: unknown;
  phase: LiveToolPhase;
  output?: string;
}

const SECRET_KEY = /token|secret|password|passwd|api[-_]?key|authorization/i;

function redact(value: unknown, depth: number): unknown {
  if (depth > 4 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    out[key] = SECRET_KEY.test(key) ? '[redacted]' : redact(v, depth + 1);
  }
  return out;
}

/** Sanitised preview text for event args (any landed form). */
export function sanitizeArgsPreview(args: unknown): string {
  if (typeof args === 'string') {
    try {
      const parsed: unknown = JSON.parse(args);
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        return JSON.stringify(redact(parsed, 0));
      }
    } catch { /* plain text args pass through verbatim */ }
    return args;
  }
  if (args === null || args === undefined) return '';
  if (typeof args === 'object') {
    try { return JSON.stringify(redact(args, 0)); }
    catch { return ''; }
  }
  return String(args);
}

function statusOf(phase: LiveToolPhase): string {
  return phase === 'prepared' ? 'pending' : phase === 'running' ? 'running' : 'settled';
}

const PHASES: ReadonlySet<string> = new Set(['prepared', 'running', 'settled']);

/** Upsert one event into the live row list (new array, order kept).
 *  Malformed events (no callId / unknown phase) are ignored, so a
 *  mis-shaped seam can never mint fake rows. */
export function applyLiveToolEvent(
  current: readonly LiveToolCall[], event: LiveToolEvent,
): LiveToolCall[] {
  if (typeof event?.callId !== 'string' || event.callId === '' ||
      !PHASES.has(event.phase)) return [...current];
  const row: LiveToolCall = {
    id: event.callId,
    name: event.name,
    arguments: sanitizeArgsPreview(event.args),
    status: statusOf(event.phase),
    ...(event.output !== undefined ? { output: event.output } : {}),
  };
  const index = current.findIndex((r) => r.id === event.callId);
  if (index < 0) return [...current, row];
  const next = [...current];
  const existing = next[index];
  next[index] = {
    ...existing,
    name: event.name !== '' ? event.name : existing.name,
    arguments: row.arguments !== '' ? row.arguments : existing.arguments,
    status: row.status,
    output: event.output ?? existing.output,
  };
  return next;
}

/** Fold a whole event stream into live rows, in arrival order. */
export function liveToolsFromEvents(
  events: readonly LiveToolEvent[],
): LiveToolCall[] {
  return events.reduce<LiveToolCall[]>(
    (rows, event) => applyLiveToolEvent(rows, event), [],
  );
}
