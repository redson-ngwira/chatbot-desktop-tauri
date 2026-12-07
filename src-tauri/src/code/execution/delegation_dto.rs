//! Delegation DTOs (RP-U5..U8 / F18; additive): wire mirrors for the
//! host halves in `execution::{registry,subagents}` and
//! `git::checkpoint`. Definitions live here (the execution module
//! owns the delegation surface); `crate::code::protocol` re-exports
//! every name so existing `protocol::*` paths are unchanged. No new
//! command strings are pinned by RP-U5..U8: spawn/result ride the
//! existing begin/execute surfaces and these DTOs are the
//! registry-query payloads the bridge (B-U2) consumes.
//!
//! The `code_execution_capabilities` payload also lives here: it now
//! carries the additive delegation facts (`maxConcurrentRuns`,
//! `maxJobsPerRun`, `runs`) populated from the registry by
//! `runs::capabilities_at`. `maxDepth` is deliberately absent: the
//! registry tracks per-run depth floors but no configured global
//! maximum, and absent means "not advertised" to the TS preflight.

use super::registry::{JobRecord, RunRecord, StopRequest};
use redchats_code_core::policy::{AgentMode, Permissions};
use serde::{Deserialize, Serialize};

/// `code_execution_capabilities` payload (RP-I1 triple; facts only,
/// never a grant — RP-H6; no `directoryCreation` phantom field).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutionCapabilities {
    pub enforcement: String,
    pub backend: String,
    pub reason: String,
    pub check_programs: Vec<String>,
    pub writable_checks: bool,
    pub tools: Vec<String>,
    /// Additive F18 facts (B-U2): registry caps + live roster.
    /// `#[serde(default)]` keeps pre-F18 payloads parseable.
    #[serde(default)]
    pub max_concurrent_runs: usize,
    #[serde(default)]
    pub max_jobs_per_run: usize,
    #[serde(default)]
    pub runs: Vec<RunRecordDto>,
}

/// One job record inside a run (ticket-keyed; S2-13 shape).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobRecordDto {
    pub id: String,
    pub kind: String,
    pub label: String,
    /// `running` | `stopping` | `completed` | `failed`.
    pub state: String,
    pub reported: bool,
    /// Additive live-projection supplies (T-10 card): elapsed ticking
    /// and the ≤8 KB output tail. The registry stamps `startedAtMs`
    /// but retains no tail bytes, so `outputTail` is absent (never
    /// invented) until a tail-retaining owner supplies one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub started_at_ms: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output_tail: Option<String>,
}

/// Registry roster entry for one run (Mission Control renders only
/// scheduler-supplied records; F18-T3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunRecordDto {
    pub run_id: String,
    pub task_id: Option<String>,
    pub parent_run_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent_task_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub started_at_ms: Option<u64>,
    pub root: String,
    pub worktree_path: Option<String>,
    pub branch: Option<String>,
    pub base_sha: Option<String>,
    /// `running` | `stopping` (settled runs leave the registry).
    pub state: String,
    pub depth_floor: u32,
    pub jobs: Vec<JobRecordDto>,
}

/// Settled-unreported job notice, drained once (S2-9/S2-13).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobNoticeDto {
    pub job_id: String,
    pub run_id: String,
    pub kind: String,
    pub label: String,
    pub state: String,
}

/// Stop-request verdict (S2-11): `requested` (cancellation asked, NOT
/// stopped) or `already-finished` (nothing pending, already stopping).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StopRequestDto {
    pub run_id: String,
    pub outcome: String,
    pub pending_jobs: Vec<String>,
}

/// Settlement summary returned when a run leaves the registry.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettlementDto {
    pub run_id: String,
    pub completed_jobs: usize,
    pub failed_jobs: usize,
    pub was_stopping: bool,
}

/// Durable parent link, written before child creation (RP-U6/S2-12);
/// also the JSONL sidecar record shape next to the journal dir.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParentLinkDto {
    pub parent_run_id: String,
    pub parent_task_id: Option<String>,
    pub child_run_id: String,
    pub child_task_id: Option<String>,
    pub depth_floor: u32,
    pub descriptor_version: u32,
}

/// Versioned child descriptor snapshot (S2-12; never whole options).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChildDescriptorDto {
    pub version: u32,
    pub provider: Option<String>,
    pub model: Option<String>,
    pub effort: Option<String>,
    pub persona: Option<String>,
    pub tool_filter: Option<Vec<String>>,
}

/// Child wake mode on the one inbox (S2-12): queue-only vs turn trigger.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum WakeModeDto {
    QueueOnly,
    TriggerTurn,
}

/// Result-only child return (RP-U6): no transcript copy; partial
/// output keeps its stop reason and `success == false`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubagentResultDto {
    pub output: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub structured: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub diagnostic: Option<String>,
    pub diagnostic_truncated: bool,
    /// `completed|aborted|error|max-tokens|refusal`.
    pub stop_reason: String,
    pub changed_files: Vec<String>,
    pub success: bool,
}

/// Required-gate evidence beside a checkpoint (RP-U8).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GateEvidenceDto {
    pub name: String,
    pub required: bool,
    pub passed: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

/// Checkpoint plan/report (RP-U8). A red required gate yields
/// `ready == false` with the refusal named; it never marks ready.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointPlanDto {
    pub branch: String,
    pub base_sha: String,
    pub head_sha: String,
    pub message: String,
    pub ready: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub refusal: Option<String>,
    pub gates: Vec<GateEvidenceDto>,
}

/// PR-body data beside the existing compare handoff (RP-U8/x4 F2):
/// client-side text only — no token handling, no `gh`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrBodyDto {
    pub title: String,
    pub body: String,
    pub branch: String,
    pub base_sha: String,
}

/// Worktree-per-run allocation summary (RP-U7; crate plan mirrored).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeRunDto {
    pub run_id: String,
    pub path: String,
    pub branch: String,
    pub base_sha: Option<String>,
    pub reused: bool,
}

/// `code_begin_run` request (B-U2 additive delegation fields): the
/// flat scalar shape the TS port sends (`descriptor`/`parentTaskId`/
/// `depthFloor` omitted when absent). All three additive fields are
/// optional with serde defaults, so a pre-F18 plain begin parses and
/// behaves byte-compatibly (plain run, no parent link).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BeginRunRequest {
    pub account: String,
    pub root: String,
    pub mode: AgentMode,
    pub permissions: Option<Permissions>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub descriptor: Option<ChildDescriptorDto>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent_task_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub depth_floor: Option<u32>,
}

// --- Registry-record DTO conversions (extracted from `registry.rs`) --
// Inherent impls live here so the registry module stays within the
// size budget; `to_dto` paths are unchanged.

impl JobRecord {
    pub fn to_dto(&self) -> JobRecordDto {
        JobRecordDto {
            id: self.id.clone(),
            kind: self.kind.clone(),
            label: self.label.clone(),
            state: self.state.wire_name().to_owned(),
            reported: self.reported,
            started_at_ms: self.started_at_ms,
            // No tail retention in the registry: honestly absent.
            output_tail: None,
        }
    }
}

impl RunRecord {
    pub fn to_dto(&self) -> RunRecordDto {
        RunRecordDto {
            run_id: self.run_id.clone(),
            task_id: self.task_id.clone(),
            parent_run_id: self.parent_run_id.clone(),
            parent_task_id: self.parent_task_id.clone(),
            started_at_ms: self.started_at_ms,
            root: self.root.to_string_lossy().into_owned(),
            worktree_path: self
                .worktree_path
                .as_ref()
                .map(|p| p.to_string_lossy().into_owned()),
            branch: self.branch.clone(),
            base_sha: self.base_sha.clone(),
            state: self.state.wire_name().to_owned(),
            depth_floor: self.depth_floor,
            jobs: self.jobs.values().map(JobRecord::to_dto).collect(),
        }
    }
}

impl StopRequest {
    pub fn to_dto(&self, run_id: &str) -> StopRequestDto {
        match self {
            Self::Requested { pending_jobs } => StopRequestDto {
                run_id: run_id.to_owned(),
                outcome: "requested".into(),
                pending_jobs: pending_jobs.clone(),
            },
            Self::AlreadyFinished => StopRequestDto {
                run_id: run_id.to_owned(),
                outcome: "already-finished".into(),
                pending_jobs: Vec::new(),
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn delegation_dto_wire_names_are_pinned() {
        assert_eq!(
            serde_json::to_string(&WakeModeDto::QueueOnly).unwrap(),
            "\"queueOnly\""
        );
        assert_eq!(
            serde_json::to_string(&WakeModeDto::TriggerTurn).unwrap(),
            "\"triggerTurn\""
        );
        let run = RunRecordDto {
            run_id: "run-1".into(),
            task_id: Some("task-1".into()),
            parent_run_id: None,
            parent_task_id: None,
            started_at_ms: Some(1_736_000_000_000),
            root: "/repo".into(),
            worktree_path: None,
            branch: None,
            base_sha: None,
            state: "running".into(),
            depth_floor: 0,
            jobs: Vec::new(),
        };
        let json = serde_json::to_string(&run).unwrap();
        for field in [
            "\"runId\"",
            "\"parentRunId\"",
            "\"depthFloor\"",
            "\"baseSha\"",
            "\"startedAtMs\"",
        ] {
            assert!(json.contains(field), "{field} in {json}");
        }
        let bad = r#"{"runId":"r","unknownField":1}"#;
        assert!(serde_json::from_str::<RunRecordDto>(bad).is_err());
        // Additive begins: absent delegation fields default to None.
        let plain: BeginRunRequest = serde_json::from_str(
            r#"{"account":"a","root":"/r","mode":"build","permissions":null}"#,
        )
        .unwrap();
        assert_eq!(
            (plain.descriptor, plain.parent_task_id, plain.depth_floor),
            (None, None, None)
        );
        // Pre-F18 capabilities payloads still parse (additive defaults).
        let caps: ExecutionCapabilities = serde_json::from_str(
            r#"{"enforcement":"unavailable","backend":"none","reason":"","checkPrograms":[],"writableChecks":false,"tools":[]}"#,
        )
        .unwrap();
        assert_eq!(caps.max_concurrent_runs, 0);
        assert!(caps.runs.is_empty());
    }
}
