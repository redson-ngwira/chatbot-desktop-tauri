// §D3 phase 3 — Deterministic checkpoint (session spec S5-3/S5-4/
// S5-5): per-section excerpts over archived turns, total-capped,
// with explicit completeness flags. A checkpoint is a projection
// input, never a rewrite: building one reads turns and returns a
// record; source turns are untouched and compaction never deletes.

import type {
  CheckpointSection,
  SessionTurn,
  TaskCheckpoint,
} from '../record/schema.ts';
import {
  CHECKPOINT_MAX_SECTIONS,
  CHECKPOINT_SECTION_MAX_BYTES,
  CHECKPOINT_TOTAL_MAX_BYTES,
  SYNTHESIS_MAX_BYTES,
  checkpointArchiveCapBytes,
} from './limits.ts';
import { groupTurns, utf8Bytes } from './measure.ts';
import { clipToCap } from './prune.ts';

export function isCheckpointThroughValid(
  through: number,
  turns: readonly SessionTurn[],
): boolean {
  if (!Number.isInteger(through) || through < 0 || through > turns.length) {
    return false;
  }
  if (through === 0) return true;
  return turns[through - 1]?.role !== 'tool';
}

function renderTurn(turn: SessionTurn): string {
  const lines = [`${turn.role}: ${turn.content}`];
  for (const call of turn.calls ?? []) {
    lines.push(`tool-call ${call.name}: ${call.arguments}`);
  }
  return lines.join('\n');
}

export interface BuildCheckpointOptions {
  wireBudgetBytes: number;
  generation?: number;
}

/**
 * Build the deterministic checkpoint over turns[0..through).
 * Sections are contiguous group chunks (≤4 sections, ≤8,500 B each,
 * total ≤34,000 B and ≤18% of wire). `complete:false` (+reason)
 * whenever clipping or excerpt drops occur (S5-5).
 */
export function buildDeterministicCheckpoint(
  turns: readonly SessionTurn[],
  through: number,
  opts: BuildCheckpointOptions,
): TaskCheckpoint {
  if (!isCheckpointThroughValid(through, turns)) {
    throw new RangeError(`checkpoint through ${through} is invalid`);
  }
  const reasons = new Set<string>();
  const archiveCap = checkpointArchiveCapBytes(opts.wireBudgetBytes);
  const prefix = turns.slice(0, through);
  const groups = groupTurns(prefix);
  if (groups.length > CHECKPOINT_MAX_SECTIONS) {
    reasons.add('excerpt-dropped');
  }
  const chunkSize = Math.ceil(groups.length / CHECKPOINT_MAX_SECTIONS) || 1;
  const sections: CheckpointSection[] = [];
  let remaining = archiveCap;
  for (
    let start = 0;
    start < groups.length && sections.length < CHECKPOINT_MAX_SECTIONS;
    start += chunkSize
  ) {
    const chunk = groups.slice(start, start + chunkSize);
    const raw = chunk
      .map((group) => {
        const lines: string[] = [];
        for (let i = group.startIndex; i < group.endIndex; i += 1) {
          lines.push(renderTurn(prefix[i]));
        }
        return lines.join('\n');
      })
      .join('\n');
    const cap = Math.min(
      CHECKPOINT_SECTION_MAX_BYTES,
      Math.max(0, remaining),
    );
    const clip = clipToCap(raw, cap, 'archive');
    if (clip.clipped) reasons.add('section-clipped');
    sections.push({
      label: `Archive ${sections.length + 1}`,
      text: clip.text,
    });
    remaining -= utf8Bytes(clip.text);
    if (remaining <= 0 && start + chunkSize < groups.length) {
      reasons.add('excerpt-dropped');
      break;
    }
  }
  let text = sections
    .map((section) => `## ${section.label}\n${section.text}`)
    .join('\n\n');
  if (utf8Bytes(text) > archiveCap) {
    const clip = clipToCap(text, archiveCap, 'archive');
    text = clip.text;
    reasons.add('archive-capped');
  }
  const reasonList = [...reasons];
  const checkpoint: TaskCheckpoint = {
    through,
    complete: reasonList.length === 0,
    generation: opts.generation ?? through,
    sections,
    text,
  };
  if (reasonList.length > 0) checkpoint.reason = reasonList.join(';');
  return checkpoint;
}

/** Archive text with §D3 precedence: synthesis replaces checkpoint. */
export function checkpointArchiveText(
  checkpoint: TaskCheckpoint | undefined,
): string | null {
  if (checkpoint === undefined) return null;
  if (checkpoint.synthesis !== undefined) return checkpoint.synthesis.text;
  if (checkpoint.text !== undefined && checkpoint.text !== '') {
    return checkpoint.text;
  }
  if (checkpoint.sections !== undefined && checkpoint.sections.length > 0) {
    return checkpoint.sections
      .map((section) => `## ${section.label}\n${section.text}`)
      .join('\n\n');
  }
  return null;
}

/** Structural validation of a stored checkpoint against its turns. */
export function validateCheckpoint(
  checkpoint: TaskCheckpoint,
  turns: readonly SessionTurn[],
): string[] {
  const issues: string[] = [];
  if (!isCheckpointThroughValid(checkpoint.through, turns)) {
    issues.push('checkpoint.through invariant violated');
  }
  const sections = checkpoint.sections ?? [];
  if (sections.length > CHECKPOINT_MAX_SECTIONS) {
    issues.push('checkpoint sections exceed 4');
  }
  let total = 0;
  for (const section of sections) {
    const bytes = utf8Bytes(section.text);
    total += bytes;
    if (bytes > CHECKPOINT_SECTION_MAX_BYTES) {
      issues.push('checkpoint section exceeds 8500 bytes');
    }
  }
  const archive = checkpointArchiveText(checkpoint);
  if (archive !== null && utf8Bytes(archive) > CHECKPOINT_TOTAL_MAX_BYTES) {
    issues.push('checkpoint archive exceeds 34000 bytes');
  }
  if (checkpoint.complete === false && checkpoint.reason === undefined) {
    issues.push('incomplete checkpoint without reason');
  }
  if (
    checkpoint.synthesis !== undefined &&
    utf8Bytes(checkpoint.synthesis.text) > SYNTHESIS_MAX_BYTES
  ) {
    issues.push('synthesis text exceeds 4200 bytes');
  }
  return issues;
}
