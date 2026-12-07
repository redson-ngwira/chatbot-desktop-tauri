//! Single host protocol home (RP-A2): payload types not owned by a leaf
//! crate, plus re-exports of crate DTOs (one Rust mirror source for F2).
//! Wire names are pinned by tests below; crate enum spellings are reused
//! via `serde_json::to_value`. Scalars are individual Tauri params (JS
//! camelCase); nested payloads are `camelCase` DTOs. Worktree-create is
//! absent (P14 gate open) and spill-read is absent (F22).

use serde::{Deserialize, Serialize};

pub use redchats_code_core::dto::{ChangeView, FileEntry, FileKind};
pub use redchats_code_core::policy::{AgentMode, Decision, Permissions};
pub use redchats_code_vcs::git::GitFileChange;
pub use redchats_code_vcs::pull_request::PullRequestContext;
pub use redchats_code_vcs::worktrees::WorktreeInfo;

// --- Pinned literals (session section D2a / RP-G1/G4/G6) ---

/// Synthetic settle marker, started case (verbatim pin).
pub const SETTLE_MARKER_STARTED: &str = "The previous run ended before this tool result was saved.";
/// Duplicate tool-call id refusal (verbatim pin).
pub const DUPLICATE_ID_REFUSAL: &str = "Duplicate tool call id rejected (replay protection).";
/// Tool-call budget refusal; `CALL_LIMIT` ids per run (verbatim pin).
pub const BUDGET_EXHAUSTED: &str =
    "Tool-call budget exhausted for this run (320 calls). Continue the task to resume.";
/// Single-active-run refusal (verbatim pin).
pub const RUN_BUSY_REFUSAL: &str = "Wait for the current coding run to stop.";
/// Doom-loop guard refusal at the 4th identical prepare (RP-G4 literal).
pub const DOOM_LOOP_REFUSAL: &str = "Repeated identical tool call refused (doom-loop guard). Continue with a different step or stop.";
/// Rust replay-protection cap: tool-call ids per run (RP-G4 pin).
pub const CALL_LIMIT: usize = 320;
/// Identical (name, canonical-args) prepares tolerated before refusal.
pub const IDENTICAL_PREPARE_LIMIT: usize = 3;

// --- Projects & flies ---

/// One opened/remembered project root.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectInfo {
    pub path: String,
    pub name: String,
}

/// `code_read_file` result: fenced text content (<= 64 KiB editor pin).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileContent {
    pub path: String,
    pub text: String,
    pub size_bytes: u64,
}

/// `code_read_document` result: honest states instead of errors for
/// missing/binary/oversized targets (files F-13).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentContent {
    pub path: String,
    pub text: Option<String>,
    pub size_bytes: Option<u64>,
    pub binary: bool,
    pub oversized: bool,
    pub missing: bool,
}

// --- Review journal surface (delegates to `redchats-code-review`) ---

/// Host mirror of the crate `RecordView` (the crate type has no serde).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordViewDto {
    pub id: String,
    pub path: String,
    /// `create` | `edit` | `delete` | null (empty net diff).
    pub kind: Option<String>,
    /// `proposed` | `applying` | `applied` | `undoing` | `conflict`.
    pub phase: String,
    pub revision: u64,
    pub before: Option<String>,
    pub after: Option<String>,
}

/// Journal reconcile verdict kind (RP-A2 payload; session S7-1).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ReconcileVerdictKind {
    NotStarted,
    Applied,
    Conflict,
    Unknown,
}

/// One reconcile verdict per (scope, edit id). `scope` is the opaque
/// `scope_digest(account, root)` naming digest, never raw journal bytes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReconcileVerdict {
    pub scope: String,
    pub edit_id: String,
    pub verdict: ReconcileVerdictKind,
}

/// `code_changes` payload: net views, full records, and verdicts.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangesPayload {
    pub changes: Vec<ChangeView>,
    pub records: Vec<RecordViewDto>,
    pub verdicts: Vec<ReconcileVerdict>,
}

/// `code_stage_document` result (`outcome` mirrors crate `StageOutcome`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StageResult {
    pub outcome: String,
    pub id: Option<String>,
    pub path: String,
    pub revision: Option<u64>,
}

// --- Project context (RP-G12/G13/G14) ---

/// One framed instruction source; `text` is the framed, bounded content.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSource {
    pub path: String,
    pub text: String,
    pub truncated: bool,
}

/// `code_project_context` result (bridge B-F5 shape).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectContext {
    pub sources: Vec<ProjectSource>,
    pub notices: Vec<String>,
}

// --- Search payloads (RP-F7; `proposed`/`omittedCount` are additive) ---

/// One retained content-search hit (mirrors crate `SearchMatch`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatchDto {
    pub path: String,
    pub line: usize,
    pub column: usize,
    pub excerpt: String,
    pub proposed: bool,
}

/// `code_search_files` / `code_project_matches` payload.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchPayload {
    pub generation: u64,
    pub matches: Vec<SearchMatchDto>,
    pub omitted_count: usize,
    pub total_matches: usize,
    pub limited: bool,
    pub limit_reasons: Vec<String>,
    pub partial_files: Vec<String>,
}

/// `code_find_paths` payload (disk-only ranking; no `proposed` field).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FindPathsPayload {
    pub generation: u64,
    pub paths: Vec<String>,
    pub omitted_count: usize,
    pub limited: bool,
    pub limit_reasons: Vec<String>,
}

// --- Git / worktrees / PR ---

/// `code_git_status` summary: crate file changes merged with numstat
/// counts by path (binary rows keep `added`/`deleted` as null).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitSummary {
    pub is_repo: bool,
    pub branch: Option<String>,
    pub upstream: Option<String>,
    pub ahead: Option<u64>,
    pub behind: Option<u64>,
    pub detached: bool,
    pub changes: Vec<GitFileChange>,
    pub staged_count: usize,
    pub unstaged_count: usize,
    pub untracked_count: usize,
    pub conflicted_count: usize,
    pub binary_count: usize,
    /// Null when any change is binary (a total would be invented).
    pub added_lines: Option<u64>,
    pub deleted_lines: Option<u64>,
}

/// `code_git_action` request payload (wire kind is lowercase).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GitActionRequest {
    pub kind: GitActionKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub paths: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub staged: Option<bool>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GitActionKind {
    Stage,
    Unstage,
    Commit,
    Diff,
}

/// `code_git_action` result (argv executed, never a shell string).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitActionResult {
    pub kind: String,
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
}

/// `code_switch_worktree` result; `root` is the new current root.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeSwitchResult {
    pub path: String,
    pub root: String,
}

/// `code_open_pull_request` result: the assembled URL that was opened.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenPullRequestResult {
    pub url: String,
}

// --- Runs, tickets, tools (RP-G/H) ---

/// Key-scoped Always grant descriptor (RP-H3; no directory variant).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum GrantKeyDto {
    EditFile {
        path: String,
    },
    CheckProgram {
        program: String,
        args_prefix: Vec<String>,
    },
}

/// `code_begin_run` result.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BeginRunResult {
    pub run_id: String,
    pub root: String,
    pub mode: AgentMode,
    pub permissions: Permissions,
}

/// `code_prepare_tool` result: a single-use ticket plus the approval
/// facts the UI needs. Grants nothing by itself (RP-H6).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrepareResult {
    pub ticket_id: String,
    pub call_id: String,
    pub tool: String,
    pub kind: String,
    pub requirement: String,
    pub needs_approval: bool,
    pub grant_key: Option<GrantKeyDto>,
}

/// Permission/trace facts carried on every tool result (RP-G9).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolTrace {
    pub ticket_id: String,
    pub kind: String,
    pub requirement: String,
    pub outcome: String,
}

/// `code_execute_tool` result. Tool failures are failed results, not
/// command errors (RP-G10); command errors are reserved for ticket/run
/// discipline refusals.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolResult {
    pub call_id: String,
    pub tool: String,
    pub ok: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub trace: ToolTrace,
}

/// `code_end_run` result.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EndRunResult {
    pub run_id: String,
    pub ended: bool,
    pub was_executing: bool,
}

/// One writable-check snapshot change (digests label evidence, RP-J3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotChangeDto {
    pub path: String,
    pub before_digest: Option<String>,
    pub after_digest: Option<String>,
}

/// `run_project_command` tool output (bounded; denial classified).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckToolResult {
    pub program: String,
    pub args: Vec<String>,
    pub writable: bool,
    pub exit_code: Option<i32>,
    /// `passed` | `failed` | `timed-out` | `cancelled` | `unknown`.
    pub class: String,
    pub stdout_preview: String,
    pub stderr_preview: String,
    pub truncated: bool,
    pub omitted_bytes: usize,
    pub denial_class: Option<String>,
    pub denial_snippet: Option<String>,
    pub changes: Vec<SnapshotChangeDto>,
    pub snapshot_errors: Vec<String>,
}

// --- Terminal shapes (RP-F9a additive pins; sibling-owned bodies) ---
// Single source (coordinator ratification): the `terminal` module owns
// the DTO definitions; this protocol home only re-exports them so F2
// has one Rust mirror index. The former duplicate `TerminalSession`
// struct and `TerminalHost` trait here had no consumers and invented
// fields no terminal DTO carries, so they are deleted, not kept.

pub use crate::terminal::{
    TerminalCloseDto, TerminalInfoDto, TerminalResizeDto, TerminalStartDto, TerminalWriteDto,
};

// --- Extensions DTOs (RP-U1..U4 / B-U1; F17) ---
// Single source: definitions live with their owners under
// `code::extensions::{skills,mcp,hooks,acp}` (same precedent as the
// terminal re-exports above); this home only re-exports them so F2
// has one Rust mirror index. No new command strings: B-U1 rides the
// existing `code_project_context` / capabilities / ticket commands.
pub use super::extensions::{
    AcpNegotiation, AcpThreadKind, ExtensionsContext, HookCheckpointResult, McpServerDescriptor,
    McpToolDescriptor, RetiredSkill, SkillPolicy, SkillScope, SkillSummary,
};

// --- Delegation DTOs (RP-U5..U8 / F18; additive) ---
// Single source: definitions live in
// `code::execution::delegation_dto` (the delegation surface's owner);
// this home only re-exports them so `crate::code::protocol::*` paths
// are unchanged (same precedent as terminal/extensions above). The
// `ExecutionCapabilities` payload lives there too: it carries the
// additive registry facts populated by `runs::capabilities_at`.
pub use super::execution::delegation_dto::{
    BeginRunRequest, CheckpointPlanDto, ChildDescriptorDto, ExecutionCapabilities, GateEvidenceDto,
    JobNoticeDto, JobRecordDto, ParentLinkDto, PrBodyDto, RunRecordDto, SettlementDto,
    StopRequestDto, SubagentResultDto, WakeModeDto, WorktreeRunDto,
};

// --- Actuation DTOs (RP-U10..U12 + RP-H8b / B-U3; F20, additive) ---
// Single source: definitions live under `code::actuation` (the
// actuation surface's owner); this home only re-exports them so
// `crate::code::protocol::*` paths are unchanged (same precedent
// as terminal/extensions/delegation above). No new command
// strings: actuation rides the ticket path (PLAN §1).
#[rustfmt::skip]
pub use super::actuation::{AgentPtyInfo, AgentPtyReadiness, AgentPtyRef, ApprovalDecision, BrowserAction, BrowserActionResult, GateEvidence, GateId, GateResult, GateVerdict, HostApprovalKey,
    InterruptOutcome, PageMeasurement, PageWindow, ProbeLegResult, ProbeLegState, ReadinessReason, ScreenshotCostClass, ScreenshotRef, WorkspaceScope};

/// Crate-enum wire string via its own serde spelling (single source).
pub fn wire_of<T: Serialize>(value: &T) -> String {
    match serde_json::to_value(value) {
        Ok(serde_json::Value::String(s)) => s,
        Ok(other) => other.to_string(),
        Err(_) => "unknown".to_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verdict_and_pin_literals_are_exact() {
        assert_eq!(
            serde_json::to_string(&ReconcileVerdictKind::NotStarted).unwrap(),
            "\"not-started\""
        );
        assert_eq!(
            serde_json::to_string(&ReconcileVerdictKind::Unknown).unwrap(),
            "\"unknown\""
        );
        assert_eq!(
            SETTLE_MARKER_STARTED,
            "The previous run ended before this tool result was saved."
        );
        assert_eq!(RUN_BUSY_REFUSAL, "Wait for the current coding run to stop.");
        assert_eq!(CALL_LIMIT, 320);
    }

    #[test]
    fn grant_key_is_scoped_never_directory_wide() {
        let edit = GrantKeyDto::EditFile {
            path: "src/a.rs".into(),
        };
        let json = serde_json::to_string(&edit).unwrap();
        assert!(json.contains("\"type\":\"edit-file\""), "{json}");
        assert!(!json.contains("directory"));
        let check = GrantKeyDto::CheckProgram {
            program: "/usr/bin/cargo".into(),
            args_prefix: vec!["test".into()],
        };
        let parsed: GrantKeyDto =
            serde_json::from_str(&serde_json::to_string(&check).unwrap()).unwrap();
        assert_eq!(parsed, check);
    }
}
