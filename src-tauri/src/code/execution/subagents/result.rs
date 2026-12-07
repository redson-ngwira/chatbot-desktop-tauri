//! Wake planning + result-only child return (RP-U6/F18-T2; S2-12).
//! Split from `subagents.rs` by responsibility; every item is
//! re-exported from `execution::subagents` unchanged.

use super::super::registry::{RegistryError, RunRegistry};
use super::{DIAGNOSTIC_CAP_BYTES, DIAGNOSTIC_TRUNCATION_MARKER};
use crate::code::protocol::SubagentResultDto;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WakeMode {
    QueueOnly,
    TriggerTurn,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WakePlan {
    pub child_run_id: String,
    pub enqueue: bool,
    pub trigger_turn: bool,
}

/// Always enqueue on the one inbox; TriggerTurn wakes only when idle.
pub fn plan_wake(
    reg: &RunRegistry,
    child_run_id: &str,
    mode: WakeMode,
    child_idle: bool,
) -> Result<WakePlan, RegistryError> {
    if reg.get(child_run_id).is_none() {
        return Err(RegistryError::UnknownRun(child_run_id.into()));
    }
    Ok(WakePlan {
        child_run_id: child_run_id.into(),
        enqueue: true,
        trigger_turn: mode == WakeMode::TriggerTurn && child_idle,
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StopReason {
    Completed,
    Aborted,
    Error,
    MaxTokens,
    Refusal,
}
impl StopReason {
    pub fn wire_name(&self) -> &'static str {
        match self {
            Self::Completed => "completed",
            Self::Aborted => "aborted",
            Self::Error => "error",
            Self::MaxTokens => "max-tokens",
            Self::Refusal => "refusal",
        }
    }
}

/// Result-only return: final message, optional structured value,
/// sanitized ≤4096 B diagnostic, stop reason, changed-file refs.
#[derive(Debug, Clone, PartialEq)]
pub struct SubagentResult {
    pub output: String,
    pub structured: Option<serde_json::Value>,
    pub diagnostic: Option<String>,
    pub diagnostic_truncated: bool,
    pub stop_reason: StopReason,
    pub changed_files: Vec<String>,
}
impl SubagentResult {
    /// Partial output is never success: only `completed` reports true.
    pub fn is_success(&self) -> bool {
        self.stop_reason == StopReason::Completed
    }
    pub fn to_dto(&self) -> SubagentResultDto {
        SubagentResultDto {
            output: self.output.clone(),
            structured: self.structured.clone(),
            diagnostic: self.diagnostic.clone(),
            diagnostic_truncated: self.diagnostic_truncated,
            stop_reason: self.stop_reason.wire_name().into(),
            changed_files: self.changed_files.clone(),
            success: self.is_success(),
        }
    }
}

/// Strip controls (keep tab/newline); cap bytes with marker on cut so
/// the total never exceeds [`DIAGNOSTIC_CAP_BYTES`].
fn sanitize_diagnostic(raw: &str) -> (String, bool) {
    let cleaned: String = raw
        .chars()
        .filter(|c| !c.is_control() || matches!(c, '\t' | '\n'))
        .collect();
    if cleaned.len() <= DIAGNOSTIC_CAP_BYTES {
        return (cleaned, false);
    }
    let mut cut = DIAGNOSTIC_CAP_BYTES - DIAGNOSTIC_TRUNCATION_MARKER.len();
    while cut > 0 && !cleaned.is_char_boundary(cut) {
        cut -= 1;
    }
    (
        format!("{}{}", &cleaned[..cut], DIAGNOSTIC_TRUNCATION_MARKER),
        true,
    )
}

/// Collect a child result (`output` = session loop's chosen final message).
pub fn collect_result(
    output: &str,
    structured: Option<serde_json::Value>,
    diagnostic: Option<&str>,
    stop_reason: StopReason,
    changed_files: Vec<String>,
) -> SubagentResult {
    let (diagnostic, diagnostic_truncated) = match diagnostic {
        Some(raw) => {
            let (text, truncated) = sanitize_diagnostic(raw);
            (Some(text), truncated)
        }
        None => (None, false),
    };
    SubagentResult {
        output: output.into(),
        structured,
        diagnostic,
        diagnostic_truncated,
        stop_reason,
        changed_files,
    }
}
