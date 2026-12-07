// §D3 phase 1 — Measure (session spec S5-1, C6-2/C6-3): one budget
// status computed before window construction. Entries are projected
// groups (§D3 definitions): a single turn, or an assistant turn plus
// its following tool turns as one atomic batch. Measures are adopted
// definitions pinned by fixtures: wireBytes = JSON-framed bytes of
// the turns; promptBytes = UTF-8 bytes of turn contents plus tool
// call arguments; estimatedTokens = ceil(wireBytes/3) + mediaTokens.

import type { SessionTurn } from '../record/schema.ts';
import {
  WIRE_BYTES_PER_TOKEN,
  softTriggerBytes,
  type EffectiveBudgets,
} from './limits.ts';

const encoder = new TextEncoder();

export function utf8Bytes(text: string): number {
  return encoder.encode(text).length;
}

export interface TurnGroup {
  startIndex: number;
  /** Exclusive end index into the turns array. */
  endIndex: number;
  kind: 'batch' | 'single';
}

/** Group-atomic partition (G-57): a batch never splits. */
export function groupTurns(turns: readonly SessionTurn[]): TurnGroup[] {
  const groups: TurnGroup[] = [];
  let index = 0;
  while (index < turns.length) {
    const turn = turns[index];
    if (turn.role === 'assistant' && (turn.calls?.length ?? 0) > 0) {
      let end = index + 1;
      while (end < turns.length && turns[end].role === 'tool') end += 1;
      groups.push({ startIndex: index, endIndex: end, kind: 'batch' });
      index = end;
    } else {
      groups.push({ startIndex: index, endIndex: index + 1, kind: 'single' });
      index += 1;
    }
  }
  return groups;
}

export function turnWireBytes(turn: SessionTurn): number {
  return utf8Bytes(JSON.stringify(turn));
}

export function groupWireBytes(
  turns: readonly SessionTurn[],
  group: TurnGroup,
): number {
  let total = 0;
  for (let i = group.startIndex; i < group.endIndex; i += 1) {
    total += turnWireBytes(turns[i]);
  }
  return total;
}

function promptBytesOf(turns: readonly SessionTurn[]): number {
  let total = 0;
  for (const turn of turns) {
    total += utf8Bytes(turn.content);
    for (const call of turn.calls ?? []) {
      total += utf8Bytes(call.arguments) + utf8Bytes(call.name);
    }
  }
  return total;
}

export interface BudgetStatus {
  entries: number;
  entryBytes: number[];
  wireBytes: number;
  promptBytes: number;
  estimatedTokens: number;
  headroomBytes: number;
  softTriggerBytes: number;
  overSoftTrigger: boolean;
  overWireBudget: boolean;
  overEntryCap: boolean;
  latestEntryBytes: number;
  /** Checked branch (S5-1): the latest entry alone busts the budget. */
  latestStepTooLarge: boolean;
}

export function budgetStatus(
  turns: readonly SessionTurn[],
  budgets: EffectiveBudgets,
  opts: { mediaTokens?: number } = {},
): BudgetStatus {
  const groups = groupTurns(turns);
  const entryBytes = groups.map((group) => groupWireBytes(turns, group));
  const wireBytes = entryBytes.reduce((sum, bytes) => sum + bytes, 0);
  const latestEntryBytes = entryBytes[entryBytes.length - 1] ?? 0;
  const trigger = softTriggerBytes(budgets.wireBytes);
  const media = Math.max(0, Math.floor(opts.mediaTokens ?? 0));
  return {
    entries: groups.length,
    entryBytes,
    wireBytes,
    promptBytes: promptBytesOf(turns),
    estimatedTokens:
      Math.ceil(wireBytes / WIRE_BYTES_PER_TOKEN) + media,
    headroomBytes: budgets.wireBytes - wireBytes,
    softTriggerBytes: trigger,
    overSoftTrigger: wireBytes > trigger,
    overWireBudget: wireBytes > budgets.wireBytes,
    overEntryCap: groups.length > budgets.maxEntries,
    latestEntryBytes,
    latestStepTooLarge:
      groups.length > 0 && latestEntryBytes > budgets.wireBytes,
  };
}

export interface WindowPhaseDecision {
  prune: boolean;
  checkpoint: boolean;
  synthesisCandidate: boolean;
}

/**
 * Phase order is limits → prune → checkpoint → synthesize → project.
 * Synthesis candidacy additionally requires the §D4 due-check at a
 * safe boundary (window/synthesize.ts); this is only the trigger.
 */
export function windowPhaseDecision(status: BudgetStatus): WindowPhaseDecision {
  return {
    prune: status.overSoftTrigger,
    checkpoint: status.overSoftTrigger,
    synthesisCandidate: status.overSoftTrigger,
  };
}
