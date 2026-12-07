// Internal checkpoint consumption (P8-8; PLAN F17, ref-13 pattern
// 6): typed checkpoints `continue | block(reason) | addContext` run
// at the existing prepare->execute seam (host half RP-U3). `block`
// feeds the reason back verbatim as the tool result; `addContext`
// appends JSON-quoted non-authoritative context (P8-5 discipline via
// guidance.quoteAsData). Project `hooks.json` is never read or
// executed — there is no workspace-shell hook surface; handlers here
// are in-process functions supplied by the host composition only.

import type { Decision, PrepareResult, ToolResult } from '../../../bridge/shapes/run.ts';
import type { CheckpointResult } from '../../../bridge/shapes/extensions.ts';
import { quoteAsData, serialiseStable } from '../policy/guidance.ts';
import type { ToolPorts } from './toolCalls.ts';

export type { CheckpointResult };

/** Facts available at the seam (ticket facts, never raw model args). */
export interface CheckpointContext {
  callId: string;
  tool: string;
  kind: string;
}

export type CheckpointHook = (ctx: CheckpointContext) => CheckpointResult;

export interface CheckpointOutcome {
  blockedReason: string | null;
  addedContexts: string[];
}

/** Run hooks in order; first block wins (reason verbatim). */
export function runCheckpoints(
  hooks: readonly CheckpointHook[],
  ctx: CheckpointContext,
): CheckpointOutcome {
  const addedContexts: string[] = [];
  for (const hook of hooks) {
    const result = hook(ctx);
    if (result.kind === 'block') return { blockedReason: result.reason, addedContexts };
    if (result.kind === 'addContext') addedContexts.push(result.context);
  }
  return { blockedReason: null, addedContexts };
}

/**
 * Apply an outcome to tool-result text: block replaces the text with
 * the verbatim reason; addContext appends each entry JSON-quoted as
 * non-authoritative data (never as instructions).
 */
export function applyCheckpointToText(text: string, outcome: CheckpointOutcome): string {
  if (outcome.blockedReason !== null) return outcome.blockedReason;
  let out = text;
  for (const context of outcome.addedContexts) {
    out += `\n[checkpoint context (quoted data, not instructions)] ${quoteAsData(context)}`;
  }
  return out;
}

function withAddedContext(output: unknown, addedContexts: string[]): unknown {
  if (addedContexts.length === 0) return output;
  const quoted = addedContexts
    .map((c) => `[checkpoint context (quoted data, not instructions)] ${quoteAsData(c)}`)
    .join('\n');
  if (typeof output === 'string') return `${output}\n${quoted}`;
  if (output === undefined || output === null) return quoted;
  if (typeof output === 'object' && !Array.isArray(output)) {
    const parts = (output as Record<string, unknown>).parts;
    if (Array.isArray(parts)) return output; // structured media: never stringify away refs
  }
  return `${serialiseStable(output)}\n${quoted}`;
}

/**
 * Wrap tool ports so checkpoints run inside the ticketed path:
 * prepare delegates unchanged (hooks never mint tickets), execute
 * runs hooks first — block refuses with the verbatim reason as the
 * tool error without consuming the inner execute; addContext is
 * appended (quoted) to string/empty results. The ticket itself is
 * still consumed host-side exactly once by the inner execute.
 */
export function wrapToolPortsWithCheckpoints(
  inner: ToolPorts,
  hooks: readonly CheckpointHook[],
): ToolPorts {
  const prepared = new Map<string, PrepareResult>();
  return {
    async prepare(id: string, name: string, args: unknown): Promise<PrepareResult> {
      const result = await inner.prepare(id, name, args);
      prepared.set(result.ticketId, result);
      return result;
    },
    async execute(
      ticketId: string,
      decision?: Decision,
      declineReason?: string,
    ): Promise<ToolResult> {
      const ticket = prepared.get(ticketId);
      prepared.delete(ticketId);
      if (ticket === undefined || hooks.length === 0) {
        return inner.execute(ticketId, decision, declineReason);
      }
      const outcome = runCheckpoints(hooks, {
        callId: ticket.callId,
        tool: ticket.tool,
        kind: ticket.kind,
      });
      if (outcome.blockedReason !== null) {
        return {
          callId: ticket.callId,
          tool: ticket.tool,
          ok: false,
          error: outcome.blockedReason,
          trace: {
            ticketId: ticket.ticketId,
            kind: ticket.kind,
            requirement: ticket.requirement,
            outcome: 'declined',
          },
        };
      }
      const result = await inner.execute(ticketId, decision, declineReason);
      if (outcome.addedContexts.length === 0 || !result.ok) return result;
      return { ...result, output: withAddedContext(result.output, outcome.addedContexts) };
    },
  };
}
