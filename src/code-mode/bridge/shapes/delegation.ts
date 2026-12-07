// Delegation wire types (B-U2; PLAN F18, RP-U5/U6), mirroring the
// rust-platform spec DTO text field-for-field. No new command
// strings: descriptor/depth ride `code_begin_run` additively, run
// records and worktree-per-run ride `code_worktrees` additive
// fields, per-agent stop rides `code_end_run` (see ports).
// Ambiguities for Rust reconciliation are flagged inline: the spec
// pins field names for descriptor/result/job/worktree records, but
// not for the registry/run projections or reserve result.
import type { AgentMode } from './run.ts';
import type { ExecutionCapabilities } from './run.ts';
import type { BeginRunResult } from './run.ts';
import type { WorktreeInfo, WorktreeSwitchResult } from './versioning.ts';

/** Bounded registry cap adopted by RP-U5 (runs keyed by run id). */
export const RUN_REGISTRY_CAP = 8;
/** Job-record cap per run (ref-08 pattern 1; RP-U5 ticket-keyed map). */
export const JOB_RECORDS_PER_RUN_CAP = 10;
/** Child diagnostic cap in bytes (RP-U6; sanitized before adoption). */
export const SUBAGENT_DIAGNOSTIC_MAX_BYTES = 4096;
/** Live output-tail render cap in bytes (T-10/V-20 job-card anatomy). */
export const JOB_OUTPUT_TAIL_CAP_BYTES = 8192;

/**
 * Child-inbox wake mode (S2-12): one queue reusing the §D5 delivery
 * phase. `QueueOnly` never starts a turn; `TriggerTurn` may start
 * one when the child is idle. Values mirror the host WakeModeDto.
 */
export type QueueKind = 'QueueOnly' | 'TriggerTurn';
/** Host-side name for the same wake-mode axis (WakeModeDto). */
export type WakeMode = QueueKind;

/**
 * Child stop reason (ref-11 one-shot result mapping). Anything
 * other than `completed` is partial output, never success.
 */
export type SubagentStopReason =
  | 'completed'
  | 'aborted'
  | 'error'
  | 'max-tokens'
  | 'refusal';

/**
 * Versioned descriptor snapshot persisted for cold resume (S2-12;
 * never a whole-options snapshot). Only `version` is required;
 * absent composition fields mean "not requested", never inherited
 * silently beyond the parent-route merge the host performs.
 */
export interface DescriptorSnapshot {
  version: number;
  provider?: string;
  model?: string;
  effort?: string;
  persona?: string;
  toolFilter?: string[];
}

/**
 * Result-only child return (RP-U6; mirrors SubagentResultDto):
 * output is separated from diagnostics. The DTO always sends
 * `diagnosticTruncated`/`changedFiles`/`success`; TS marks them
 * optional (additive discipline) and session construction derives
 * `success` from the stop reason, never asserts changed files it
 * did not track (absent = untracked here, host DTO authoritative).
 */
export interface SubagentResult {
  /** Last non-empty assistant message of the child. */
  output: string;
  structured?: unknown;
  /** Sanitized diagnostic, ≤4096 B; never assistant output. */
  diagnostic?: string;
  diagnosticTruncated?: boolean;
  stopReason: SubagentStopReason;
  changedFiles?: string[];
  /** True only for stopReason `completed`; partial is never success. */
  success?: boolean;
}

/** Job lifecycle inside a run (RP-U5 ticket-keyed map states). */
export type JobState = 'running' | 'stopping' | 'completed' | 'failed';

/**
 * One background job record inside a run (S2-13 core fields
 * `{id, kind, label, state, reported}`). `startedAtMs`/`outputTail`
 * are optional live-projection supplies for the T-10 card (elapsed
 * ticking + 8 KB tail); they are not part of the persisted record
 * and absent means the card shows neither.
 */
export interface JobRecord {
  id: string;
  kind: string;
  label: string;
  state: JobState;
  reported: boolean;
  startedAtMs?: number;
  outputTail?: string;
}

/** Roster activity axis (ref-11 list-children: live/inactive). */
export type RunActivity = 'live' | 'inactive';

/** Registry run state (RunRecordDto): settled runs leave the registry. */
export type RunState = 'running' | 'stopping';

/**
 * Scheduler-supplied run/registry record, mirroring RunRecordDto
 * field-for-field (runId/taskId/parentRunId/root/worktreePath/
 * branch/baseSha/state/depthFloor/jobs). This is the ONLY record
 * Mission Control renders (T-09). Fields after the DTO core are
 * T-09 roster-projection supplies the DTO does not yet carry
 * (name/mode/activity/parentTaskId) plus live supplies
 * (startedAtMs/descriptor): optional, rendered only when the
 * scheduler supplies them, and a reported DTO gap for the
 * coordinator — never derived client-side.
 */
export interface RunRecord {
  runId: string;
  taskId?: string;
  parentRunId?: string;
  root: string;
  worktreePath?: string;
  branch?: string;
  baseSha?: string;
  state: RunState;
  depthFloor: number;
  jobs: JobRecord[];
  name?: string;
  mode?: AgentMode;
  activity?: RunActivity;
  parentTaskId?: string;
  descriptor?: DescriptorSnapshot;
  startedAtMs?: number;
}

/** Durable parent link written before child creation (ParentLinkDto). */
export interface ParentLinkRecord {
  parentRunId: string;
  parentTaskId?: string;
  childRunId: string;
  childTaskId?: string;
  depthFloor: number;
  descriptorVersion: number;
}

/**
 * Reserve-before-create result (B-U2 "reserve result"), aligned
 * to the durable ParentLinkDto facts plus the session descriptor.
 * Slot held until commit or release; dropping an uncommitted
 * reservation releases capacity.
 */
export interface ReserveResult {
  childTaskId: string;
  parentTaskId?: string;
  depthFloor: number;
  descriptorVersion: number;
  descriptor?: DescriptorSnapshot;
  parentLink?: ParentLinkRecord;
}

/** Stop-request verdict (StopRequestDto; S2-11 kill-is-request). */
export interface StopRequestRecord {
  runId: string;
  outcome: KillOutcome;
  pendingJobs: string[];
}

/** Worktree-per-run record (B-U2 fields exactly). */
export interface WorktreePerRun {
  worktreePath: string;
  branch: string;
  baseSha: string;
  taskId: string;
}

/** Kill-is-request outcome (S2-11): stopped is claimed only at settlement. */
export type KillOutcome = 'requested' | 'already-finished';

/** `code_begin_run` result with B-U2 additive delegation fields. */
export interface ExtendedBeginRunResult extends BeginRunResult {
  descriptor?: DescriptorSnapshot;
  depthFloor?: number;
  jobs?: JobRecord[];
  runs?: RunRecord[];
}

/**
 * `code_execution_capabilities` with B-U2 additive delegation
 * facts. The cap field names are the reconciliation surface with
 * the Rust sibling; absent caps mean "not advertised", never an
 * invented numeric limit.
 */
export interface ExtendedDelegationCapabilities extends ExecutionCapabilities {
  maxDepth?: number;
  maxConcurrentRuns?: number;
  maxJobsPerRun?: number;
  runs?: RunRecord[];
}

/** `code_worktrees` entry with additive run/worktree-run fields. */
export interface ExtendedWorktreeInfo extends WorktreeInfo {
  run?: RunRecord;
  worktreeRun?: WorktreePerRun;
}

/** `code_switch_worktree` result with the additive run field. */
export interface ExtendedWorktreeSwitchResult extends WorktreeSwitchResult {
  run?: RunRecord;
}

// --- Scheduler-record projections (T-09/T-10 render logic, pure) ---
// These helpers project supplied records only: they invent no
// agents, statuses, or records, and never derive a field client-side
// (no title copying, no guessed activity). MissionControl renders
// their output verbatim.

/** First cap-many job records for one run, plus the omitted count. */
export function capRunJobs(
  jobs: readonly JobRecord[],
): { jobs: JobRecord[]; omitted: number } {
  const capped = jobs.slice(0, JOB_RECORDS_PER_RUN_CAP);
  return { jobs: [...capped], omitted: Math.max(0, jobs.length - capped.length) };
}

/** Stop-button label for a job state; settled jobs show no button. */
export function jobStopLabel(state: JobState): 'Stop' | 'Stopping…' | null {
  if (state === 'running') return 'Stop';
  if (state === 'stopping') return 'Stopping…';
  return null;
}

/** Unread marker: settled but not yet reported (reported-once, S2-9). */
export function jobIsUnread(job: JobRecord): boolean {
  return (job.state === 'completed' || job.state === 'failed') && !job.reported;
}

function utf8LenChar(cp: number): number {
  return cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
}

/**
 * Render cap on the legible tail: the last ≤8192 UTF-8 bytes of
 * `tail`, on a code-point boundary. Shorter input is unchanged.
 */
export function capJobOutputTail(tail: string): string {
  const points = [...tail];
  let bytes = 0;
  let start = points.length;
  for (let i = points.length - 1; i >= 0; i -= 1) {
    const len = utf8LenChar(points[i].codePointAt(0) ?? 0);
    if (bytes + len > JOB_OUTPUT_TAIL_CAP_BYTES) break;
    bytes += len;
    start = i;
  }
  return points.slice(start).join('');
}

/** Roster path supply: worktree path when supplied, else the run root. */
export function runDisplayPath(run: RunRecord): string {
  return run.worktreePath ?? run.root;
}

/**
 * Roster activity: an explicitly supplied activity wins; otherwise
 * registry presence is liveness (settled runs leave the registry,
 * so any supplied record is `live` by the DTO's own contract).
 */
export function runActivityOf(run: RunRecord): RunActivity {
  return run.activity ?? 'live';
}
