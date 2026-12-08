// Live Accept-all / Reject-all for DiffReviewPane over the journal
// records returned by `code_changes`. Semantics mirror the review
// crate: `code_review` applies a `proposed` record (writes `after`);
// rejecting a proposed record drops it untouched (`code_forget_edit`);
// rejecting an applied record restores `before` (`code_undo`).
// In-flight (`applying`/`undoing`) records are skipped, never forced.
// Loops run sequentially and collect per-record failures so one bad
// record does not hide the rest; the pane surfaces them honestly.
import { codeForgetEdit, codeReview, codeUndo } from '../bridge/ports/proposals.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import type { RecordView } from '../bridge/shapes/proposal.ts';
import { resolveProjectRoot } from './projectScope.ts';

export interface ChangeActionFailure {
  id: string;
  path: string;
  error: string;
}

export interface ChangeActionOutcome {
  /** Records the host accepted the operation for. */
  done: RecordView[];
  /** Records whose host call rejected (loop continued past them). */
  failures: ChangeActionFailure[];
  /** Records left untouched because their phase forbids the operation. */
  skipped: RecordView[];
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

type JournalOp = (args: { account: string; root: string; id: string; revision: number }, invoke?: BridgeInvoke) => Promise<RecordView>;

/** Apply every `proposed` record (`code_review`); others are skipped. */
export async function acceptAllChanges(
  records: RecordView[],
  account: string,
  invoke?: BridgeInvoke,
): Promise<ChangeActionOutcome> {
  const outcome: ChangeActionOutcome = { done: [], failures: [], skipped: [] };
  const targets = records.filter((r) => r.phase === 'proposed');
  outcome.skipped = records.filter((r) => r.phase !== 'proposed');
  if (targets.length === 0) return outcome;
  const root = await resolveProjectRoot(invoke);
  for (const record of targets) {
    try {
      outcome.done.push(await codeReview(
        { account, root, id: record.id, revision: record.revision }, invoke,
      ));
    } catch (e) {
      outcome.failures.push({ id: record.id, path: record.path, error: errText(e) });
    }
  }
  return outcome;
}

/**
 * Reject every record: `proposed`/`conflict` are dropped without
 * touching disk (`code_forget_edit`); `applied` restores `before`
 * (`code_undo`); `applying`/`undoing` are skipped for reconcile.
 */
export async function rejectAllChanges(
  records: RecordView[],
  account: string,
  invoke?: BridgeInvoke,
): Promise<ChangeActionOutcome> {
  const outcome: ChangeActionOutcome = { done: [], failures: [], skipped: [] };
  const opFor = (r: RecordView): JournalOp | null => {
    if (r.phase === 'proposed' || r.phase === 'conflict') return codeForgetEdit;
    if (r.phase === 'applied') return codeUndo;
    return null;
  };
  const targets = records.filter((r) => opFor(r) !== null);
  outcome.skipped = records.filter((r) => opFor(r) === null);
  if (targets.length === 0) return outcome;
  const root = await resolveProjectRoot(invoke);
  for (const record of targets) {
    const op = opFor(record) as JournalOp;
    try {
      outcome.done.push(await op(
        { account, root, id: record.id, revision: record.revision }, invoke,
      ));
    } catch (e) {
      outcome.failures.push({ id: record.id, path: record.path, error: errText(e) });
    }
  }
  return outcome;
}
