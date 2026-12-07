// §D3 phase 5 — Project (session spec S2-5, C6-3): group-atomic
// model window = clipped anchor (first user turn) + checkpoint/
// synthesis archive (assistant role, never a user turn) + recent tail
// with assistant+tool batches kept whole. Compaction is projection,
// never deletion: projection reads stored turns and returns copies;
// the source records are byte-identical afterwards. A queued
// follow-up is never swallowed here — it lives on the task record,
// outside the turn list this module projects.

import type {
  SessionTurn,
  TaskCheckpoint,
} from '../record/schema.ts';
import {
  LATEST_STEP_TOO_LARGE,
  anchorCapBytes,
  checkpointArchiveCapBytes,
} from './limits.ts';
import { checkpointArchiveText } from './checkpoint.ts';
import {
  groupTurns,
  groupWireBytes,
  utf8Bytes,
  type TurnGroup,
} from './measure.ts';
import { clipToCap } from './prune.ts';

export { groupTurns };
export type { TurnGroup };

export type ArchiveKind = 'checkpoint' | 'synthesis';

/** Compaction entity emitted for the conversation fold (C-46 seam). */
export interface CompactionEntity {
  through: number;
  text: string;
  kind: ArchiveKind;
  generation: number;
}

export interface ProjectionResult {
  turns: SessionTurn[];
  entries: number;
  anchorTurnIndex: number | null;
  anchored: boolean;
  archivedThrough: number;
  archiveKind: ArchiveKind | null;
  compaction: CompactionEntity | null;
  issues: string[];
}

export interface ProjectOptions {
  checkpoint?: TaskCheckpoint;
  wireBudgetBytes: number;
}

/**
 * Build the model-visible window. In-budget history without an
 * archive passes byte-identical. The anchor is the clipped first
 * user turn (≤2,000 B and ≤7% sub-cap) unless that group already
 * sits in the tail. The latest group is always kept whole, even
 * when it alone busts the budget (measure flags that branch; a
 * batch is never split to fit).
 */
export function projectWindow(
  turns: readonly SessionTurn[],
  opts: ProjectOptions,
): ProjectionResult {
  const issues: string[] = [];
  const groups = groupTurns(turns);
  const groupBytes = groups.map((group) => groupWireBytes(turns, group));
  const totalBytes = groupBytes.reduce((sum, bytes) => sum + bytes, 0);
  const checkpoint = opts.checkpoint;
  const archiveTextRaw =
    checkpoint !== undefined ? checkpointArchiveText(checkpoint) : null;
  const archivedThrough =
    checkpoint !== undefined && archiveTextRaw !== null
      ? checkpoint.through
      : 0;

  // Byte-identical fast path: everything fits, nothing archived.
  if (archiveTextRaw === null && totalBytes <= opts.wireBudgetBytes) {
    const anchorIndex = turns.findIndex((turn) => turn.role === 'user');
    return {
      turns: turns.map((turn) => ({ ...turn })),
      entries: groups.length,
      anchorTurnIndex: anchorIndex >= 0 ? anchorIndex : null,
      anchored: anchorIndex >= 0,
      archivedThrough: 0,
      archiveKind: null,
      compaction: null,
      issues,
    };
  }

  // Archive slot: synthesis replaces checkpoint text (precedence in
  // checkpointArchiveText); capped at 18% sub-cap / 34,000 B total.
  let archiveTurn: SessionTurn | null = null;
  let archiveKind: ArchiveKind | null = null;
  let compaction: CompactionEntity | null = null;
  if (archiveTextRaw !== null && checkpoint !== undefined) {
    const cap = checkpointArchiveCapBytes(opts.wireBudgetBytes);
    const clipped = clipToCap(archiveTextRaw, cap, 'archive');
    archiveKind =
      checkpoint.synthesis !== undefined ? 'synthesis' : 'checkpoint';
    const generation = checkpoint.generation ?? checkpoint.through;
    archiveTurn = {
      role: 'assistant',
      content: clipped.text,
      trace: {
        state: 'checkpoint-archive',
        through: checkpoint.through,
        kind: archiveKind,
      },
    };
    compaction = {
      through: checkpoint.through,
      text: clipped.text,
      kind: archiveKind,
      generation,
    };
    if (clipped.clipped) issues.push('archive-capped');
  }

  // Anchor slot: clipped first user turn.
  const anchorIndex = turns.findIndex((turn) => turn.role === 'user');
  let anchorTurn: SessionTurn | null = null;
  let anchorBytes = 0;
  if (anchorIndex >= 0) {
    const source = turns[anchorIndex];
    const cap = anchorCapBytes(opts.wireBudgetBytes);
    const clipped = clipToCap(source.content, cap, 'anchor');
    anchorTurn =
      clipped.clipped || clipped.text !== source.content
        ? { ...source, content: clipped.text }
        : { ...source };
    anchorBytes = utf8Bytes(JSON.stringify(anchorTurn));
  }

  // Tail: whole groups, newest first, within the remaining budget.
  const archiveBytes =
    archiveTurn === null ? 0 : utf8Bytes(JSON.stringify(archiveTurn));
  let remaining =
    opts.wireBudgetBytes - archiveBytes - (anchorTurn !== null ? anchorBytes : 0);
  const tailGroupIndexes: number[] = [];
  for (let g = groups.length - 1; g >= 0; g -= 1) {
    if (groupBytes[g] <= remaining) {
      tailGroupIndexes.unshift(g);
      remaining -= groupBytes[g];
    } else {
      break;
    }
  }
  if (
    tailGroupIndexes.length === 0 &&
    groups.length > 0 &&
    archivedThrough < turns.length
  ) {
    // Keep the latest group whole rather than splitting it; measure
    // surfaces LATEST_STEP_TOO_LARGE for the loop to report.
    tailGroupIndexes.push(groups.length - 1);
    issues.push(LATEST_STEP_TOO_LARGE);
  }

  const inTail = new Set<number>();
  for (const g of tailGroupIndexes) {
    for (let i = groups[g].startIndex; i < groups[g].endIndex; i += 1) {
      inTail.add(i);
    }
  }
  const projected: SessionTurn[] = [];
  const anchorInTail = anchorIndex >= 0 && inTail.has(anchorIndex);
  if (anchorTurn !== null && !anchorInTail) projected.push(anchorTurn);
  if (archiveTurn !== null) projected.push(archiveTurn);
  for (const index of [...inTail].sort((a, b) => a - b)) {
    projected.push({ ...turns[index] });
  }

  return {
    turns: projected,
    entries: groups.length,
    anchorTurnIndex: anchorIndex >= 0 ? anchorIndex : null,
    anchored: anchorIndex >= 0,
    archivedThrough,
    archiveKind,
    compaction,
    issues,
  };
}
