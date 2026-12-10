//! Wire DTOs for the run/ticket surface, mirroring
//! `bridge/shapes/run.ts` field-for-field.

use serde::Serialize;

use redchats_code_core::policy::{AgentMode, ApprovalOutcome, Permissions, Requirement, ToolKind};
use serde_json::Value;

/// `code_begin_run` result (`run.ts` `BeginRunResult`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BeginRunResult {
    pub run_id: String,
    pub root: String,
    pub mode: AgentMode,
    pub permissions: Permissions,
}

/// Key-scoped grant descriptor (`run.ts` `GrantKeyDto`): exact-file
/// edit, or program + args prefix for checks. No directory variant.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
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

/// `code_prepare_tool` result (`run.ts` `PrepareResult`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrepareResult {
    pub ticket_id: String,
    pub call_id: String,
    pub tool: String,
    pub kind: ToolKind,
    pub requirement: Requirement,
    pub needs_approval: bool,
    pub grant_key: Option<GrantKeyDto>,
}

/// Permission/trace facts on a tool result (`run.ts` `ToolTrace`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolTrace {
    pub ticket_id: String,
    pub kind: ToolKind,
    pub requirement: Requirement,
    pub outcome: ApprovalOutcome,
}

/// `code_execute_tool` result (`run.ts` `ToolResult`); `output` and
/// `error` are absent when unset.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolResult {
    pub call_id: String,
    pub tool: String,
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub trace: ToolTrace,
}

/// `code_end_run` result (`run.ts` `EndRunResult`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EndRunResult {
    pub run_id: String,
    pub ended: bool,
    pub was_executing: bool,
}

/// `agent_execute_approved_shell` result.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ApprovedShellResult {
    /// `done` | `error` (mirrors the appended tool row stat).
    pub status: String,
    pub output: String,
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_protocol::Decision;

    #[test]
    fn wire_spellings_match_run_ts() {
        for (mode, wire) in [
            (AgentMode::Ask, "\"ask\""),
            (AgentMode::Plan, "\"plan\""),
            (AgentMode::Build, "\"build\""),
        ] {
            assert_eq!(serde_json::to_string(&mode).unwrap(), wire);
        }
        assert_eq!(
            serde_json::to_string(&Permissions::new(true, false)).unwrap(),
            r#"{"stageEdits":true,"runChecks":false}"#
        );
        assert_eq!(serde_json::to_string(&Decision::Once).unwrap(), "\"once\"");
        assert_eq!(
            serde_json::to_string(&Decision::Decline).unwrap(),
            "\"decline\""
        );
        let edit_key = GrantKeyDto::EditFile {
            path: "src/a.ts".to_owned(),
        };
        assert_eq!(
            serde_json::to_string(&edit_key).unwrap(),
            r#"{"type":"edit-file","path":"src/a.ts"}"#
        );
        let check_key = GrantKeyDto::CheckProgram {
            program: "/usr/bin/cargo".to_owned(),
            args_prefix: vec!["test".to_owned()],
        };
        assert_eq!(
            serde_json::to_string(&check_key).unwrap(),
            r#"{"type":"check-program","program":"/usr/bin/cargo","argsPrefix":["test"]}"#
        );
        assert_eq!(
            serde_json::to_string(&Requirement::NeedsApproval).unwrap(),
            "\"needsApproval\""
        );
        assert_eq!(
            serde_json::to_string(&ApprovalOutcome::ApproveAndRemember).unwrap(),
            "\"approveAndRemember\""
        );
    }
}
