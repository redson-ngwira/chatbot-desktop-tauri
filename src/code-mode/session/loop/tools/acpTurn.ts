// Thread-kind + ACP turn consumption (D1-8; PLAN F17, p6 patterns
// 1/2/5): additive `kind: "native"|"external-acp"|"terminal-pty"` on
// the task record (default native; schema index signature carries it
// without migration). Feature gating is by kind — steer and profiles
// are native-only (turn boundaries/profile ownership are the native
// agent's), archive is reversible for native/external threads while
// terminal threads close instead of archiving and never enter
// history. External ACP turns enter the same transcript as ordinary
// turns (same budget/window pipeline downstream); unknown updates
// render generically with the raw payload preserved verbatim in the
// turn trace. Host negotiation/execution is rust RP-U4; negotiated
// availability here never implies approval or sandboxing.

import type { AcpNegotiation, ThreadKind } from '../../../bridge/shapes/extensions.ts';
import type { SessionTurn } from '../../record/schema.ts';

export type { ThreadKind };

/** Kind of a task record; missing/invalid means native (additive). */
export function threadKindOf(task: { kind?: unknown }): ThreadKind {
  const kind = task.kind;
  return kind === 'external-acp' || kind === 'terminal-pty' ? kind : 'native';
}

export interface ThreadKindFeatures {
  /** Step-boundary steering (native only: boundaries are known). */
  steer: boolean;
  /** Native agent profiles/tools ownership (native only). */
  profiles: boolean;
  /** Reversible archive (terminal threads close instead). */
  archive: boolean;
  /** Thread ends by closing (terminal-pty). */
  closeOnly: boolean;
  /** Enters thread history (terminal threads never do). */
  history: boolean;
}

/** Kind table x feature gate (D1-8 fixture pins this verbatim). */
export const THREAD_KIND_FEATURES: Record<ThreadKind, ThreadKindFeatures> = {
  native: { steer: true, profiles: true, archive: true, closeOnly: false, history: true },
  'external-acp': { steer: false, profiles: false, archive: true, closeOnly: false, history: true },
  'terminal-pty': { steer: false, profiles: false, archive: false, closeOnly: true, history: false },
};

export function featuresForKind(kind: ThreadKind): ThreadKindFeatures {
  return THREAD_KIND_FEATURES[kind];
}

export function canSteer(kind: ThreadKind): boolean {
  return THREAD_KIND_FEATURES[kind].steer;
}

/** True iff the agent offered `dotted` capability (omitted = unsupported). */
export function agentSupports(negotiation: AcpNegotiation, dotted: string): boolean {
  let cur: unknown = negotiation.agentCapabilities;
  for (const part of dotted.split('.')) {
    if (typeof cur !== 'object' || cur === null) return false;
    cur = (cur as Record<string, unknown>)[part];
    if (cur === undefined) return false;
  }
  return cur !== false && cur !== null;
}

export interface AcpUpdateRecord {
  kind: string;
  /** Raw payload preserved verbatim (unknown kinds round-trip). */
  raw: unknown;
}

function recordOf(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Parse one `session/update` payload; kind from `sessionUpdate`. */
export function parseAcpUpdate(raw: unknown): AcpUpdateRecord {
  const top = recordOf(raw);
  const nested = recordOf(top?.update);
  const kind =
    (typeof top?.sessionUpdate === 'string' ? top.sessionUpdate : undefined) ??
    (typeof nested?.sessionUpdate === 'string' ? nested.sessionUpdate : undefined) ??
    'unknown';
  return { kind, raw };
}

function chunkText(update: AcpUpdateRecord): string | null {
  const raw = recordOf(update.raw);
  const body = recordOf(raw?.update) ?? raw;
  const content = recordOf(body?.content);
  if (typeof content?.text === 'string' && content.type === 'text') return content.text;
  if (typeof body?.text === 'string') return body.text;
  return null;
}

/**
 * Convert one ACP update into a transcript turn. Message chunks
 * render as assistant text; every other kind (known or unknown)
 * renders a generic line while the raw payload is preserved
 * verbatim in `trace.acpRaw` — in history, never coerced.
 */
export function acpUpdateToTurn(update: AcpUpdateRecord): SessionTurn {
  const text = chunkText(update);
  const isMessage =
    update.kind === 'agent_message_chunk' || update.kind === 'user_message_chunk';
  return {
    role: 'assistant',
    content: isMessage && text !== null ? text : `[ACP update: ${update.kind}]`,
    trace: { acpKind: update.kind, acpRaw: update.raw },
  };
}
