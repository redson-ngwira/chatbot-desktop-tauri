//! Guardian-gated shell dispatch for prepared tickets (moved from
//! `dispatch.rs`).

use serde_json::json;

use redchats_agent_core::tools::handlers::{ShellOutcome, ToolHandlers};
use redchats_code_core::policy::ApprovalOutcome;
use redchats_protocol::Decision;

use super::super::guardian_default;
use super::{DispatchResult, format_executed, run_shell};

/// Shared `shell` / `run_project_command` execution: guardian
/// policy gate inside [`run_shell`], flattened outcome shape
/// (`{stdout, stderr, code}` output, formatted error on failure).
pub(super) fn dispatch_shell_command(
    handlers: &ToolHandlers,
    command: &str,
    decision: Option<Decision>,
) -> DispatchResult {
    let approved = matches!(decision, Some(Decision::Once | Decision::Always));
    match run_shell(handlers, command, &guardian_default(), approved) {
        ShellOutcome::Executed {
            stdout,
            stderr,
            code,
        } => {
            let ok = code == Some(0);
            DispatchResult {
                ok,
                output: Some(json!({
                    "stdout": stdout,
                    "stderr": stderr,
                    "code": code,
                })),
                error: if ok {
                    None
                } else {
                    Some(format_executed(&stdout, &stderr, code))
                },
                outcome: None,
            }
        }
        ShellOutcome::NeedsApproval { reason, .. } => DispatchResult {
            ok: false,
            output: None,
            error: Some(reason),
            outcome: Some(ApprovalOutcome::Declined),
        },
        ShellOutcome::Forbidden { reason, .. } => DispatchResult {
            ok: false,
            output: None,
            error: Some(format!("forbidden: {reason}")),
            outcome: Some(ApprovalOutcome::Forbidden),
        },
        // Nothing ran (no direct-host fallback); fail closed.
        ShellOutcome::SandboxUnavailable { reason } => DispatchResult {
            ok: false,
            output: None,
            error: Some(format!("sandbox unavailable: {reason}")),
            outcome: Some(ApprovalOutcome::Forbidden),
        },
    }
}
