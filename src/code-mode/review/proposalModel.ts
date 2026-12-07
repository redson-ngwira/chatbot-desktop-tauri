// Pure proposal grouping / action / exactness models (R-02..R-06,
// R-15/R-18/R-19/R-23a). Presentation only: the journal (via the
// bridge `code_changes` refetch) owns phases and revisions; this
// module never invents an optimistic phase.

import type { ChangeView, RecordKind, RecordPhase, RecordView } from '../bridge/shapes/proposal.ts';

export type ProposalKindLabel = 'created' | 'deleted' | 'edited';

/** Kind from wire meta when present, else from the before/after sides. */
export function kindLabelOf(record: Pick<RecordView, 'kind' | 'before' | 'after'>): ProposalKindLabel {
  const kind: RecordKind = record.kind;
  if (kind === 'create') return 'created';
  if (kind === 'delete') return 'deleted';
  if (kind === 'edit') return 'edited';
  if (record.before === null) return 'created';
  if (record.after === null) return 'deleted';
  return 'edited';
}

/** Net before/after per path: earliest before, latest after (R-02). */
export function deriveNetViews(records: readonly RecordView[]): ChangeView[] {
  const nets: ChangeView[] = [];
  for (const record of records) {
    const existing = nets.find((n) => n.path === record.path);
    if (existing !== undefined) existing.after = record.after;
    else nets.push({ path: record.path, before: record.before, after: record.after });
  }
  return nets.filter((n) => n.before !== n.after);
}

export interface ProposalGroups {
  proposed: RecordView[];
  applied: RecordView[];
  conflict: RecordView[];
  inFlight: RecordView[];
  /** Paths whose net diff emptied — their rows drop instead of rendering empty hunks (R-18). */
  droppedEmptyPaths: string[];
}

function byPathThenId(a: RecordView, b: RecordView): number {
  if (a.path !== b.path) return a.path < b.path ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Group journal records for display. A path whose folded net diff is
 * empty drops its rows entirely (R-18/B9); the caller notes the drop.
 */
export function groupRecords(records: readonly RecordView[]): ProposalGroups {
  const nets = deriveNetViews(records);
  const netPaths = new Set(nets.map((n) => n.path));
  const dropped = new Set<string>();
  for (const record of records) if (!netPaths.has(record.path)) dropped.add(record.path);
  const groups: ProposalGroups = {
    proposed: [], applied: [], conflict: [], inFlight: [],
    droppedEmptyPaths: [...dropped].sort(),
  };
  for (const record of records) {
    if (!netPaths.has(record.path)) continue;
    if (record.phase === 'conflict') groups.conflict.push(record);
    else if (record.phase === 'applied') groups.applied.push(record);
    else if (record.phase === 'applying' || record.phase === 'undoing') groups.inFlight.push(record);
    else groups.proposed.push(record);
  }
  groups.proposed.sort(byPathThenId);
  groups.applied.sort(byPathThenId);
  groups.conflict.sort(byPathThenId);
  groups.inFlight.sort(byPathThenId);
  return groups;
}

export interface RecordAction {
  enabled: boolean;
  /** Stated reason whenever disabled (R-03); empty when enabled. */
  reason: string;
}

export interface RecordActions {
  apply: RecordAction;
  undo: RecordAction;
  /** Label follows the journal-defined fix path for the phase ('Discard' proposed, else 'Forget'). */
  forget: RecordAction & { label: 'Discard' | 'Forget' };
}

/** Per-phase action gates (R-03/R-04): conflicts never offer Apply. */
export function actionsForRecord(record: RecordView): RecordActions {
  const phase: RecordPhase = record.phase;
  if (phase === 'proposed') {
    return {
      apply: { enabled: true, reason: '' },
      undo: { enabled: false, reason: 'Undo is available after this proposal is applied.' },
      forget: { enabled: true, reason: '', label: 'Discard' },
    };
  }
  if (phase === 'applied') {
    return {
      apply: { enabled: false, reason: 'Already applied. Undo restores the journalled before text.' },
      undo: { enabled: true, reason: '' },
      forget: { enabled: true, reason: '', label: 'Forget' },
    };
  }
  if (phase === 'conflict') {
    return {
      apply: { enabled: false, reason: 'Conflict: verify the file in the workspace — the staged before no longer matches disk. Discard or Forget to clear it.' },
      undo: { enabled: false, reason: 'Conflict: verify the file in the workspace first.' },
      forget: { enabled: true, reason: '', label: 'Forget' },
    };
  }
  const verb = phase === 'applying' ? 'Applying' : 'Undoing';
  return {
    apply: { enabled: false, reason: `${verb} is in flight — phases refetch from the journal after it settles.` },
    undo: { enabled: false, reason: `${verb} is in flight — phases refetch from the journal after it settles.` },
    forget: { enabled: false, reason: `${verb} is in flight — reconcile settles it before Forget is offered.`, label: 'Forget' },
  };
}

export type ProposalEmptyKind = 'truly-empty' | 'filtered-empty' | 'some';

/** Filtered-empty ≠ truly-empty (R-17/B8): the caller states which one it is. */
export function emptyKindFor(
  totalRecords: number,
  filteredCount: number,
  query: string,
): ProposalEmptyKind {
  if (filteredCount > 0) return 'some';
  if (query.trim() !== '' && totalRecords > 0) return 'filtered-empty';
  return 'truly-empty';
}

export function filterRecords(records: readonly RecordView[], query: string): RecordView[] {
  const q = query.trim().toLowerCase();
  if (q === '') return [...records];
  return records.filter((r) => r.path.toLowerCase().includes(q) || r.id.toLowerCase().includes(q));
}

export interface ApplyAllPlan {
  /** Eligible (proposed) records in sorted path order (R-23a serial half). */
  eligible: RecordView[];
  skipped: Array<{ record: RecordView; reason: string }>;
}

/**
 * Serial Apply-all plan (R-23a, F8/F12 half): preflight each file at
 * click time against the records as last refetched — only `proposed`
 * rows are eligible; anything else is skipped with its reason and
 * nothing is touched for it. The preflight-all half is F19 (R-23b).
 */
export function planApplyAll(records: readonly RecordView[]): ApplyAllPlan {
  const eligible: RecordView[] = [];
  const skipped: ApplyAllPlan['skipped'] = [];
  for (const record of [...records].sort(byPathThenId)) {
    if (record.phase === 'proposed') eligible.push(record);
    else skipped.push({ record, reason: actionsForRecord(record).apply.reason });
  }
  return { eligible, skipped };
}

export type ProposalOutcomeStatus = 'applied' | 'failed' | 'skipped';

export interface ProposalOutcome {
  id: string;
  path: string;
  status: ProposalOutcomeStatus;
  message: string;
}

/**
 * Local mirror of the spec's `AppliedPatchDelta {changes, exact}`
 * (R-15/R-19). The landed bridge wire returns a bare `RecordView`
 * per apply, so exactness is assembled here monotonically: any
 * failure, skip, or a supplied `exact = false` makes the delta
 * inexact. Earlier committed edits stay applied; no rollback is
 * claimed that did not happen.
 */
export interface AppliedPatchDelta {
  changes: ProposalOutcome[];
  exact: boolean;
}

export function deriveAppliedPatchDelta(
  outcomes: readonly ProposalOutcome[],
  suppliedExact?: boolean | null,
): AppliedPatchDelta {
  const exact = suppliedExact !== false
    && outcomes.every((o) => o.status === 'applied');
  return { changes: [...outcomes], exact };
}

/** A record renders as inexact when supplied-exact says false or its outcome failed. */
export function isRecordInexact(
  record: RecordView,
  exactById: Readonly<Record<string, boolean>> | undefined,
  outcomes: readonly ProposalOutcome[] | undefined,
): boolean {
  if (exactById?.[record.id] === false) return true;
  const outcome = outcomes?.find((o) => o.id === record.id);
  return outcome?.status === 'failed' || outcome?.status === 'skipped';
}

export function isBundleInexact(
  delta: AppliedPatchDelta | null | undefined,
  exactById: Readonly<Record<string, boolean>> | undefined,
): boolean {
  if (delta !== null && delta !== undefined && !delta.exact) return true;
  return exactById !== undefined && Object.values(exactById).some((v) => v === false);
}

/** Hunk-comment scope text queued as a task follow-up message (R-12). */
export function hunkCommentMessage(
  path: string,
  hunkIndex: number,
  newLineNo: number | null,
  text: string,
): string {
  const where = newLineNo === null ? `hunk ${hunkIndex + 1}` : `hunk ${hunkIndex + 1}, line ${newLineNo}`;
  return `Feedback on ${path} (${where}): ${text}`;
}
