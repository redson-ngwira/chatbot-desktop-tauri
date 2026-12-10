// Run/ticket/tool wire types, mirroring
// `src-tauri/src/code/protocol.rs` field-for-field (RP-A2 single
// home) plus the `code-core` policy DTOs it re-exports. The B-F6
// enforcement triple rides `ExecutionCapabilities`: facts only,
// never a grant. Ticket/grant shapes are key-scoped by construction:
// an exact-file edit grant or a program+args-prefix check grant.
// No directory-wide grant variant exists.

/** Agent mode axis (lowercase wire names). */
export type AgentMode = 'ask' | 'plan' | 'build';

/** Permission toggles axis. */
export interface Permissions {
  stageEdits: boolean;
  runChecks: boolean;
}

/** Display preset; `custom` is derived for display, never stored/sent. */
export type Preset = 'ask' | 'plan' | 'build' | 'custom';

/** Tool-kind axis: reads overlap; edits and checks are barriers. */
export type ToolKind = 'read' | 'edit' | 'check';

/** What a call requires before it may run (camelCase wire spellings). */
export type Requirement = 'automatic' | 'needsApproval' | 'forbidden';

/** A human/tool decision on a ticket (lowercase wire names). */
export type Decision = 'automatic' | 'once' | 'always' | 'decline';

/** Verdict carried on every tool result trace (camelCase spellings). */
export type ApprovalOutcome =
  | 'automatic'
  | 'grantedByAlways'
  | 'approvedOnce'
  | 'approveAndRemember'
  | 'declined'
  | 'forbidden';

/**
 * Key-scoped Always grant descriptor (internally tagged `type`,
 * kebab-case tag spellings; no directory variant).
 */
export type GrantKeyDto =
  | { type: 'edit-file'; path: string }
  | { type: 'check-program'; program: string; argsPrefix: string[] };

/** Model-facing tools the host dispatches (single catalogue home). */
export type CodeToolName =
  | 'list_files'
  | 'read_file'
  | 'read_document'
  | 'find_paths'
  | 'search_files'
  | 'project_matches'
  | 'git_status'
  | 'project_context'
  | 'stage_document'
  | 'run_project_command';

/** `code_begin_run` result. */
export interface BeginRunResult {
  runId: string;
  root: string;
  mode: AgentMode;
  permissions: Permissions;
}

/**
 * `code_prepare_tool` result: a single-use ticket plus the approval
 * facts the UI needs. Grants nothing by itself.
 */
export interface PrepareResult {
  ticketId: string;
  callId: string;
  tool: string;
  kind: ToolKind;
  requirement: Requirement;
  needsApproval: boolean;
  grantKey: GrantKeyDto | null;
}

/** Permission/trace facts carried on every tool result. */
export interface ToolTrace {
  ticketId: string;
  kind: ToolKind;
  requirement: Requirement;
  outcome: ApprovalOutcome;
}

/**
 * `code_execute_tool` result. Tool failures are failed results, not
 * command errors; command errors are reserved for ticket/run
 * discipline refusals. `output`/`error` are absent (skipped) when unset.
 */
export interface ToolResult {
  callId: string;
  tool: string;
  ok: boolean;
  output?: unknown;
  error?: string;
  trace: ToolTrace;
}

/** `code_end_run` result. */
export interface EndRunResult {
  runId: string;
  ended: boolean;
  wasExecuting: boolean;
}

/** One writable-check snapshot change (digests label evidence). */
export interface SnapshotChange {
  path: string;
  beforeDigest: string | null;
  afterDigest: string | null;
}

/** Outcome class of one bounded check run. */
export type CheckClass =
  | 'passed'
  | 'failed'
  | 'timed-out'
  | 'cancelled'
  | 'unknown';

/** `run_project_command` tool output (bounded; denial classified). */
export interface CheckToolResult {
  program: string;
  args: string[];
  writable: boolean;
  exitCode: number | null;
  class: CheckClass;
  stdoutPreview: string;
  stderrPreview: string;
  truncated: boolean;
  omittedBytes: number;
  denialClass: string | null;
  denialSnippet: string | null;
  changes: SnapshotChange[];
  snapshotErrors: string[];
}

/** Enforcement strength (RP-I1 wire literals). */
export type EnforcementLevel = 'full' | 'partial' | 'unavailable';

/** Sandbox backend identity (RP-I1 wire literals; `none` = no backend). */
export type SandboxBackend = 'bwrap' | 'seatbelt' | 'windows-acl' | 'none';

/**
 * B-S14 parallel-read admission (PLAN F19, mirroring rust RP-H7 /
 * `execution/parallel.rs` field-for-field): a bounded ticket-keyed
 * batch riding `code_prepare_tool`/`code_execute_tool` per ticket
 * (no new command). Reads overlap up to `READ_BATCH_CAP`; edit/check
 * are barriers. A write-kind ticket in a read batch is a type-level
 * impossibility: `ReadBatchTicket.tool`/`kind` admit no edit/check.
 */

/** Maximum concurrently executing reads in one batch (RP-H7 cap 4). */
export const READ_BATCH_CAP = 4;

/** The exact Read tool names admitted to overlap (RP-H7). */
export const READ_TOOL_NAMES: readonly ParallelReadToolName[] = [
  'list_files',
  'read_file',
  'read_document',
  'find_paths',
  'search_files',
  'project_matches',
  'git_status',
  'project_context',
];

/** The eight read tools admitted to overlap (RP-H7 admission set). */
export type ParallelReadToolName =
  | 'list_files'
  | 'read_file'
  | 'read_document'
  | 'find_paths'
  | 'search_files'
  | 'project_matches'
  | 'git_status'
  | 'project_context';

/** Fail-closed admission: kind exactly `read` and a named read tool. */
export function isParallelReadTool(
  name: string,
  kind: ToolKind,
): name is ParallelReadToolName {
  return kind === 'read' && (READ_TOOL_NAMES as readonly string[]).includes(name);
}

/**
 * One admitted read ticket in a batch: the per-ticket order index is
 * its ticket (input) order, in which results commit regardless of
 * completion order. `kind` is the literal `'read'` by construction.
 */
export interface ReadBatchTicket {
  ticketId: string;
  callId: string;
  tool: ParallelReadToolName;
  kind: 'read';
  orderIndex: number;
}

/**
 * Admission envelope for one bounded read batch (cap 4): at most
 * `READ_BATCH_CAP` tickets, indices in ticket order. Rides the
 * per-ticket prepare/execute commands; no batch command exists.
 */
export interface ReadBatchAdmission {
  batchId: string;
  cap: typeof READ_BATCH_CAP;
  tickets: readonly ReadBatchTicket[];
}

/**
 * One planned scheduling segment over a model step (mirrors rust
 * `Segment`): consecutive admitted reads grouped by input index, or
 * a single barrier whose kind is `edit`/`check` — never `read`.
 */
export type AdmissionSegment =
  | { type: 'reads'; batchId: string; orderIndices: readonly number[] }
  | { type: 'barrier'; orderIndex: number; kind: Exclude<ToolKind, 'read'> };

/**
 * One settled call in a batch (mirrors rust `BatchOutcome`), always
 * reported in ticket order: cancelled-unstarted calls settle
 * synthetically so call/result pairing survives; started work drains.
 */
export type BatchOutcome<T> =
  | { state: 'completed'; value: T }
  | { state: 'failed'; error: string }
  | { state: 'cancelled-unstarted' };

/**
 * `code_execution_capabilities` payload (RP-I1 triple; facts only,
 * never a grant). "Available but no tools" (`tools: []` under `full`)
 * is distinct from `unavailable` enforcement.
 */
export interface ExecutionCapabilities {
  enforcement: EnforcementLevel;
  backend: SandboxBackend;
  reason: string;
  checkPrograms: string[];
  writableChecks: boolean;
  tools: string[];
  /** Additive host fact (std::env::consts::OS), when present. */
  platform?: string;
}
