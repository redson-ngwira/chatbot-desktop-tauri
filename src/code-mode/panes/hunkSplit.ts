// Split live single-hunk change files into unified-diff-style hunks
// and stage accepted subsets through `code_stage_hunks`.
//
// Live `code_changes` views arrive as ONE aggregated diff per file
// (projectScope.changeToFile). Per-hunk decisions need real hunks, so
// groups of changed lines separated by more than 2*context unchanged
// lines become separate hunks (3 lines of context each, standard
// unified-diff grouping). The indices sent to `code_stage_hunks` are
// positions in this split; the host splits the RECORD's diff the
// same way — that alignment is only provable live (see report).
import { codeStageHunks } from '../bridge/ports/proposals.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import type { ChangeFile, Decisions, Hunk, HunkLine } from './paneModel.ts';
import { decisionFor } from './paneModel.ts';

/** Context lines kept around each change group (unified-diff default). */
export const HUNK_CONTEXT = 3;

/** Line ranges [start, end) of each hunk inside `lines`. */
export function hunkRanges(lines: readonly HunkLine[], context: number = HUNK_CONTEXT): Array<[number, number]> {
  const changes: number[] = [];
  lines.forEach((line, i) => {
    if (line.kind !== 'ctx') changes.push(i);
  });
  if (changes.length === 0) return lines.length > 0 ? [[0, lines.length]] : [];
  const ranges: Array<[number, number]> = [];
  let groupFirst = changes[0] as number;
  let groupLast = changes[0] as number;
  const push = () => {
    ranges.push([
      Math.max(0, groupFirst - context),
      Math.min(lines.length, groupLast + context + 1),
    ]);
  };
  for (const idx of changes) {
    // Gap of unchanged lines between groupLast and idx; >2*context splits.
    if (idx - groupLast - 1 > context * 2) {
      push();
      groupFirst = idx;
    }
    groupLast = idx;
  }
  push();
  return ranges;
}

/** `@@ -a,b +c,d @@` header for a line slice (counts from line kinds). */
export function hunkHeader(lines: readonly HunkLine[]): string {
  if (lines.length === 0) return '@@ -0,0 +0,0 @@';
  const oldLines = lines.filter((l) => l.kind !== 'add');
  const newLines = lines.filter((l) => l.kind !== 'del');
  const oldStart = lines.find((l) => l.oldNo != null)?.oldNo ?? 0;
  const newStart = lines.find((l) => l.newNo != null)?.newNo ?? 0;
  return `@@ -${oldStart},${oldLines.length} +${newStart},${newLines.length} @@`;
}

/**
 * Split one hunk's lines into unified hunks. A single group keeps the
 * original id (decision keys stay stable); multiple groups get
 * `#<index>` suffixes. Hunks that already carry a header (fixtures)
 * pass through untouched.
 */
export function splitHunk(hunk: Hunk): Hunk[] {
  if (hunk.header) return [hunk];
  const ranges = hunkRanges(hunk.lines);
  if (ranges.length <= 1) {
    return [{ ...hunk, header: hunkHeader(hunk.lines) }];
  }
  return ranges.map(([start, end], i) => {
    const lines = hunk.lines.slice(start, end);
    return { id: `${hunk.id}#${i}`, header: hunkHeader(lines), lines };
  });
}

/** Split every (still aggregated) hunk of every live file, in order. */
export function splitLiveFiles(files: ChangeFile[]): ChangeFile[] {
  return files.map((file) => ({ ...file, hunks: file.hunks.flatMap(splitHunk) }));
}

/** One file's accepted-hunk staging request against its journal record. */
export interface HunkStageTarget {
  path: string;
  recordId: string;
  revision: number;
  /** 0-based indices of ACCEPTED hunks only (pending/rejected are left out). */
  keepHunks: number[];
}

/**
 * Staging targets for the current decisions: one per file that has a
 * journal record and at least one accepted hunk. Files without a
 * record (net view could not be matched) never stage.
 */
export function stageHunksTargets(files: ChangeFile[], decisions: Decisions): HunkStageTarget[] {
  const targets: HunkStageTarget[] = [];
  for (const file of files) {
    if (!file.recordId || file.revision == null) continue;
    const keepHunks = file.hunks
      .map((hunk, i) => (decisionFor(decisions, hunk.id) === 'accepted' ? i : -1))
      .filter((i) => i >= 0);
    if (keepHunks.length > 0) {
      targets.push({ path: file.path, recordId: file.recordId, revision: file.revision, keepHunks });
    }
  }
  return targets;
}

/** Decisions with every hunk of the given paths reset to pending (key removed). */
export function clearPathDecisions(decisions: Decisions, files: ChangeFile[], paths: string[]): Decisions {
  const next = { ...decisions };
  const wanted = new Set(paths);
  for (const file of files) {
    if (!wanted.has(file.path)) continue;
    for (const hunk of file.hunks) delete next[hunk.id];
  }
  return next;
}

export interface StageHunksFailure {
  path: string;
  error: string;
}

export interface StageHunksOutcome {
  /** File paths the host accepted staging for. */
  donePaths: string[];
  failures: StageHunksFailure[];
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Stage each target sequentially; one failure never hides the rest. */
export async function stageSelectedHunks(
  targets: HunkStageTarget[],
  args: { account: string; root: string },
  invoke?: BridgeInvoke,
): Promise<StageHunksOutcome> {
  const outcome: StageHunksOutcome = { donePaths: [], failures: [] };
  for (const target of targets) {
    try {
      await codeStageHunks({
        account: args.account,
        root: args.root,
        id: target.recordId,
        revision: target.revision,
        keepHunks: target.keepHunks,
      }, invoke);
      outcome.donePaths.push(target.path);
    } catch (e) {
      outcome.failures.push({ path: target.path, error: errText(e) });
    }
  }
  return outcome;
}
