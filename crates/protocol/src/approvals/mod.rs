//! Tool-approval DTOs.
//!
//! [`PendingApproval`] mirrors `bridge/shapes/session.ts` field-for-
//! field (`callId`, `tool`, `kind`, `prompt`, `detail`); it is the
//! single recoverable pending approval persisted while the waiter is
//! open. [`ApprovalDecision`] mirrors the session D5 waiter outcome
//! ids in `src/code-mode/bridge/approval.ts` exactly
//! (`approve-once`, `scoped-grant`, `decline-with-reason`, `skip`),
//! and maps onto the host [`Decision`] (from
//! `bridge/shapes/run.ts`) the way that file's option table does
//! (`skip` carries no host decision). The browser host-approval
//! `ApprovalDecision` in `bridge/shapes/actuation.ts`
//! (`'allow' | 'deny'`) is a different domain and is not reused here.

use serde::{Deserialize, Serialize};

/// The single recoverable pending approval (session.ts `PendingApproval`).
///
/// `kind` is the tool-kind axis (`read` | `edit` | `check`,
/// `bridge/shapes/run.ts` `ToolKind`), carried as a string.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingApproval {
    pub call_id: String,
    pub tool: String,
    pub kind: String,
    pub prompt: String,
    pub detail: String,
}

/// Session D5 waiter outcome (bridge/approval.ts `ApprovalWaiterOutcome`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ApprovalDecision {
    ApproveOnce,
    ScopedGrant,
    DeclineWithReason,
    Skip,
}

/// A human/tool decision on a ticket (run.ts `Decision`): the only
/// decision spelling the host accepts for `code_execute_tool`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Decision {
    Automatic,
    Once,
    Always,
    Decline,
}

impl ApprovalDecision {
    /// Host decision this outcome carries (approval.ts option table);
    /// `None` for `Skip`, which resolves session-side with no execute
    /// decision.
    pub const fn host_decision(self) -> Option<Decision> {
        match self {
            Self::ApproveOnce => Some(Decision::Once),
            Self::ScopedGrant => Some(Decision::Always),
            Self::DeclineWithReason => Some(Decision::Decline),
            Self::Skip => None,
        }
    }

    /// True only for decline-with-reason (approval.ts: session
    /// collects the reason before resolving).
    pub const fn requires_reason(self) -> bool {
        matches!(self, Self::DeclineWithReason)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pending_approval_call_id_key() {
        let pending = PendingApproval {
            call_id: "c1".into(),
            tool: "read_file".into(),
            kind: "read".into(),
            prompt: "Run read_file?".into(),
            detail: "read_file is a read-only tool call.".into(),
        };
        let json = serde_json::to_string(&pending).unwrap();
        assert_eq!(
            json,
            r#"{"callId":"c1","tool":"read_file","kind":"read","prompt":"Run read_file?","detail":"read_file is a read-only tool call."}"#
        );
        assert_eq!(
            serde_json::from_str::<PendingApproval>(&json).unwrap(),
            pending
        );
    }

    #[test]
    fn approval_decision_wire_spellings_and_host_mapping() {
        let cases = [
            (
                ApprovalDecision::ApproveOnce,
                "\"approve-once\"",
                Some(Decision::Once),
            ),
            (
                ApprovalDecision::ScopedGrant,
                "\"scoped-grant\"",
                Some(Decision::Always),
            ),
            (
                ApprovalDecision::DeclineWithReason,
                "\"decline-with-reason\"",
                Some(Decision::Decline),
            ),
            (ApprovalDecision::Skip, "\"skip\"", None),
        ];
        for (decision, wire, host) in cases {
            assert_eq!(serde_json::to_string(&decision).unwrap(), wire);
            assert_eq!(decision.host_decision(), host);
            assert_eq!(
                decision.requires_reason(),
                decision == ApprovalDecision::DeclineWithReason
            );
        }
    }
}
