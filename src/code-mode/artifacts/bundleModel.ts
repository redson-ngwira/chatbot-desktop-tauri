// Pure diff-bundle model (A-03/A-21, F12-T2): refs/kinds derivation
// ONLY here — hunks come from the review folder's SINGLE derivation
// (`deriveHunks`, re-exported by review/HunkDiff.tsx; this module
// imports the pure hunk model so `node --test` can run it, the
// component imports HunkDiff from the .tsx surface — same function,
// never a second derivation, X-17). Bundle apply is the review
// R-23a serial half: preflight each file at click time, apply in
// sorted order, exact per-file outcomes; earlier files stay applied
// on mid-bundle failure and NO rollback is claimed. Preflight-all
// semantics are sequenced in PLAN F19 (R-23b).

import type { RecordView } from '../bridge/shapes/proposal.ts';
import { deriveHunks, type HunkDerivation } from '../review/hunkModel.ts';
import {
  deriveAppliedPatchDelta, type AppliedPatchDelta, type ProposalOutcome,
} from '../review/proposalModel.ts';

export type BundleGenerationState = 'ready' | 'preparing' | 'failed';

/** A-21(d): generated-document facts beside a bundle file (PDF source + render-verify). */
export interface BundleGeneratedDocument {
  sourcePath?: string;
  sourceKind?: 'markdown' | 'html' | 'code' | string;
  renderVerify?: 'verified' | 'failed' | 'pending' | 'unknown' | string;
  /** Semantic-diff note; the per-page diff itself is files F-21. */
  semanticDiffNote?: string;
}

/** One bundle file ref: journal identity + before/after texts. */
export interface BundleFileRef {
  id: string;
  path: string;
  before: string | null;
  after: string | null;
  revision?: number;
  phase?: string;
  kind?: string;
  /** Supplied exactness for this file; false flips the bundle inexact (R-15). */
  exact?: boolean;
  /** Explicit binary/untracked rows are named rows, never fake-diffed (A-03/R-14). */
  binary?: boolean;
  untracked?: boolean;
  byteSize?: number;
  generationState?: BundleGenerationState;
  generatedDocument?: BundleGeneratedDocument;
}

/** Bridge RecordView → bundle file ref (mounting seam helper). */
export function fileRefFromRecord(record: RecordView): BundleFileRef {
  return {
    id: record.id, path: record.path, before: record.before, after: record.after,
    revision: record.revision, phase: record.phase,
    ...(record.kind !== null ? { kind: record.kind } : {}),
  };
}

export type BundleFileKindLabel = 'created' | 'deleted' | 'edited' | 'binary' | 'untracked';

export interface BundleFileDerived {
  file: BundleFileRef;
  kindLabel: BundleFileKindLabel;
  derivation: HunkDerivation;
  added: number;
  deleted: number;
  /** Named row (binary or untracked): name/size facts, no hunks rendered. */
  isNamedRow: boolean;
}

export function deriveBundleFile(file: BundleFileRef): BundleFileDerived {
  const derivation = deriveHunks(file.before, file.after);
  const binary = file.binary === true || derivation.binary;
  let kindLabel: BundleFileKindLabel;
  if (file.untracked === true) kindLabel = 'untracked';
  else if (binary) kindLabel = 'binary';
  else if (file.kind === 'create' || (file.kind === undefined && file.before === null)) kindLabel = 'created';
  else if (file.kind === 'delete' || (file.kind === undefined && file.after === null)) kindLabel = 'deleted';
  else kindLabel = 'edited';
  return {
    file, kindLabel, derivation,
    added: binary ? 0 : derivation.addedLines,
    deleted: binary ? 0 : derivation.deletedLines,
    isNamedRow: binary || file.untracked === true,
  };
}

export function deriveBundleFiles(files: readonly BundleFileRef[]): BundleFileDerived[] {
  return files.map(deriveBundleFile);
}

export interface BundleSummary {
  fileCount: number;
  added: number;
  deleted: number;
  binaryCount: number;
  /** Monotone exactness (R-15): supplied exact=false or any inexact file flips it. */
  exact: boolean;
  inexact: boolean;
}

export function summarizeBundle(
  derived: readonly BundleFileDerived[],
  suppliedExact?: boolean | null,
): BundleSummary {
  const exact = suppliedExact !== false
    && derived.every((d) => d.file.exact !== false);
  return {
    fileCount: derived.length,
    added: derived.reduce((n, d) => n + d.added, 0),
    deleted: derived.reduce((n, d) => n + d.deleted, 0),
    binaryCount: derived.filter((d) => d.kindLabel === 'binary').length,
    exact, inexact: !exact,
  };
}

/** Collapsed one-liner (A-02): inexact bundles never present trustworthy totals. */
export function bundleCollapsedTitle(
  derived: readonly BundleFileDerived[],
  suppliedExact?: boolean | null,
): string {
  const s = summarizeBundle(derived, suppliedExact);
  if (s.inexact) return `Diff bundle inexact · ${s.fileCount} file${s.fileCount === 1 ? '' : 's'} (net diff cleared)`;
  return `Diff bundle · ${s.fileCount} file${s.fileCount === 1 ? '' : 's'} +${s.added} −${s.deleted}`;
}

function byPathThenId(a: BundleFileRef, b: BundleFileRef): number {
  if (a.path !== b.path) return a.path < b.path ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function phaseSkipReason(phase: string): string {
  if (phase === 'conflict') return 'Conflict: verify the file in the workspace — preflight refused this file.';
  if (phase === 'applied') return 'Already applied.';
  return `${phase} is in flight — phases refetch from the journal after it settles.`;
}

function errText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message !== '' ? error.message : fallback;
}

/** Per-file apply seam (one frozen per-id command call in the host). */
export type BundleApplyFn = (file: BundleFileRef) => Promise<unknown>;
/** Click-time preflight for ONE file: false = refuse, string = refuse with reason. */
export type BundlePreflightFn = (file: BundleFileRef) => boolean | string | void | Promise<boolean | string | void>;

export interface BundleApplyResult {
  outcomes: ProposalOutcome[];
  /** Monotone delta (review R-15): exact only when every file applied. */
  delta: AppliedPatchDelta;
}

/**
 * Serial bundle apply (R-23a / F12-T2), the honest interim until
 * F19 preflight-all: files are sorted by path, each is preflighted
 * AT CLICK TIME just before its own apply, and applied serially.
 * Earlier files STAY applied when a later file fails — outcomes say
 * so per file and no rollback is claimed.
 */
export async function applyBundleSerial(
  files: readonly BundleFileRef[],
  apply: BundleApplyFn,
  opts: { preflight?: BundlePreflightFn; suppliedExact?: boolean | null } = {},
): Promise<BundleApplyResult> {
  const outcomes: ProposalOutcome[] = [];
  for (const file of [...files].sort(byPathThenId)) {
    let skipReason: string | null = null;
    if (file.exact === false) {
      skipReason = 'Inexact file — its net diff is cleared; verify it in the workspace before applying.';
    } else if (file.phase !== undefined && file.phase !== 'proposed') {
      skipReason = phaseSkipReason(file.phase);
    } else if (opts.preflight !== undefined) {
      try {
        const verdict = await opts.preflight(file);
        if (verdict === false) skipReason = `Preflight refused ${file.path} at click time.`;
        else if (typeof verdict === 'string' && verdict !== '') skipReason = verdict;
      } catch (cause) {
        skipReason = errText(cause, `Preflight failed for ${file.path}.`);
      }
    }
    if (skipReason !== null) {
      outcomes.push({ id: file.id, path: file.path, status: 'skipped', message: skipReason });
      continue;
    }
    try {
      await apply(file);
      outcomes.push({ id: file.id, path: file.path, status: 'applied', message: '' });
    } catch (cause) {
      outcomes.push({ id: file.id, path: file.path, status: 'failed', message: errText(cause, 'apply failed') });
    }
  }
  return { outcomes, delta: deriveAppliedPatchDelta(outcomes, opts.suppliedExact) };
}

/** Bytes for named binary/untracked rows (A-03). */
export function formatNamedRowSize(file: BundleFileRef): string {
  return file.byteSize !== undefined ? `${file.byteSize.toLocaleString()} bytes` : 'size unknown';
}
