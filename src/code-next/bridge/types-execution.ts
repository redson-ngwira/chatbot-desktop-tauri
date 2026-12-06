/* ------------------------------------------------------------------ */
/* Runs and tool execution                                             */
/* (`execution/mod.rs`, `execution/policy.rs`, old `execution.ts`)     */
/* ------------------------------------------------------------------ */

export interface ExecutionPermissions {
  stageEdits: boolean;
  runChecks: boolean;
}

/** Rust `Permissions` (camelCase) — wire name for the same shape. */
export type Permissions = ExecutionPermissions;

export type AgentMode = 'ask' | 'plan' | 'build';

export interface RunKey {
  id: string;
  taskId: string;
}

/** Rust `BeginRun` (camelCase) fields, sent as the `request` argument. */
export interface BeginRunRequest {
  key: RunKey;
  accountId: string;
  projectRoot: string;
  permissions: ExecutionPermissions;
  mode: AgentMode;
}

/** Rust `Decision` (camelCase): `automatic | once | always | decline`. */
export type ToolDecision = 'automatic' | 'once' | 'always' | 'decline';

export type Decision = ToolDecision;

/** Rust `Prepared` (camelCase). */
export interface Prepared {
  ticket: number;
  needsApproval: boolean;
}

/** Rust `ToolResult` — name used by the old `execution.ts` (`ToolOutcome`). */
export interface ToolOutcome {
  text: string;
  failed: boolean;
  permissions: ExecutionPermissions;
}

export type ToolResult = ToolOutcome;

/** Rust `checks/output.rs` `Stream` (lowercase). */
export type OutputStream = 'stdout' | 'stderr';

/** Rust `CommandOutput` (`checks/output.rs`), sent on the `output` channel. */
export interface CommandOutput {
  stream: OutputStream;
  bytes: number[];
}

/* ------------------------------------------------------------------ */
/* Execution capabilities (`checks/mod.rs`, `checks/catalog.rs`)      */
/* ------------------------------------------------------------------ */

/** Rust `catalog::Check` (kebab-case). */
export type ExecutionCheck =
  | 'go-test'
  | 'go-build'
  | 'cargo-test'
  | 'cargo-check'
  | 'python-tests'
  | 'node-test';

export interface ExecutionCapabilities {
  checks: ExecutionCheck[];
  commands: string[];
  workspaceCommands: boolean;
  directoryCreation?: boolean;
}
