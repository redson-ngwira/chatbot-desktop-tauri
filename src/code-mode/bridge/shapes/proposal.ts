// Proposal/review wire types, mirroring
// `src-tauri/src/code/protocol.rs` field-for-field (RP-A2 single
// home) plus the crate DTOs it re-exports. Journal verdicts are the
// sole journal surface session consumes (B-F2/G-59); bridge never
// writes journal bytes or formats.

/** A journalled before/after pair for one path (null = create/delete side). */
export interface ChangeView {
  path: string;
  before: string | null;
  after: string | null;
}

/** `create` | `edit` | `delete` | null (empty net diff). */
export type RecordKind = 'create' | 'edit' | 'delete' | null;

/** `proposed` | `applying` | `applied` | `undoing` | `conflict`. */
export type RecordPhase =
  | 'proposed'
  | 'applying'
  | 'applied'
  | 'undoing'
  | 'conflict';

/** Host mirror of the review crate record view. */
export interface RecordView {
  id: string;
  path: string;
  kind: RecordKind;
  phase: RecordPhase;
  revision: number;
  before: string | null;
  after: string | null;
}

/** Journal reconcile verdict kind (kebab-case wire spellings). */
export type ReconcileVerdictKind =
  | 'not-started'
  | 'applied'
  | 'conflict'
  | 'unknown';

/** One reconcile verdict per (scope, edit id). */
export interface ReconcileVerdict {
  /** Opaque `scope_digest(account, root)` naming digest. */
  scope: string;
  editId: string;
  verdict: ReconcileVerdictKind;
}

/** `code_changes` payload: net views, full records, and verdicts. */
export interface ChangesPayload {
  changes: ChangeView[];
  records: RecordView[];
  verdicts: ReconcileVerdict[];
}

/** `code_stage_document` result outcome (mirrors crate `StageOutcome`). */
export type StageOutcome = 'created' | 'chained' | 'dropped';

/** `code_stage_document` result. */
export interface StageResult {
  outcome: StageOutcome;
  id: string | null;
  path: string;
  revision: number | null;
}
