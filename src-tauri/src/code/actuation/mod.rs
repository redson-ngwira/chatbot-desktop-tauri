//! Actuation host (RP-U10/U11/U12 + RP-H8b, PLAN F20): browser T2
//! behind the V-12 seven-gate checklist, preview screenshots, and
//! the agent persistent PTY. Experiment→implementation honesty
//! (eng-12b): live legs that cannot run here report
//! `unavailable-by-platform` as recorded findings (see `gate`),
//! every T2 action refuses while any gate is unpassed, and there
//! is no hosted-T3 code path at all. DTO single source lives here;
//! `code::protocol` only re-exports (terminal/extensions precedent).

pub mod agent_pty;
pub mod browser;
pub mod gate;
pub mod policy;
pub mod screenshot;

pub use agent_pty::{
    AGENT_PTY_COLS, AGENT_PTY_ROWS, AgentPtyBackend, AgentPtyInfo, AgentPtyReadiness, AgentPtyRef,
    AgentPtyStore, InterruptOutcome, PageWindow, ReadinessReason,
};
pub use browser::{
    BrowserAction, BrowserActionResult, BrowserDispatcher, PageMeasurement, WorkspaceScope,
    parse_browser_action, wire_action_kinds,
};
pub use gate::{
    GateEvidence, GateId, GateResult, GateVerdict, ProbeLegResult, ProbeLegState, evaluate_gates,
    probe_leg_results, recorded_gate_evidence, t2_claim_allowed,
};
pub use policy::{
    ActionClass, ApprovalCache, ApprovalDecision, HostApprovalKey, ObservationNode, PageFacts,
    PageVerdict, PendingApproval, RunBudget, TabOwner, classify_action, classify_page,
    sanitize_observation,
};
pub use screenshot::{
    CaptureRequest, CapturedFrame, EvidencePath, MAX_PER_TASK_SCREENSHOTS, MAX_SCREENSHOT_BYTES,
    MAX_SCREENSHOT_LONG_EDGE_PX, REDACTION_NOTE, ScreenshotCostClass, ScreenshotRef,
    ScreenshotSource, ScreenshotStore, UnavailableScreenshotSource, css_scale_dimensions,
    evidence_filename, redact_url_for_card,
};

use std::fmt;

/// Every actuation refusal, as a handleable enum. The
/// `UnavailableByPlatform` variant names the gate/context so a
/// failed experiment leg is a recorded finding, never a claim.
#[derive(Debug, Clone, PartialEq)]
pub enum ActuationError {
    /// Live leg unavailable on this platform/run (named gate/context).
    UnavailableByPlatform { context: String, reason: String },
    /// A V-12 gate failed its recorded evidence.
    GateBlocked { gate: &'static str },
    /// Per-host network/start approval required (RP-H8b); `escalated`
    /// marks submit/pay/upload/delete/credential classes that never
    /// ride a cached allow.
    NeedsApproval {
        key: Option<HostApprovalKey>,
        reason: String,
        escalated: bool,
    },
    /// Cached or drop-resolved denial cancels execution (RP-H8b).
    Denied { key: HostApprovalKey },
    /// Login/CAPTCHA/OTP: pause for a human (eng-12b prerequisite 2).
    PauseForHuman { reason: String },
    /// Hard escalation class: never autonomous even when cached.
    Escalate { reason: String },
    /// Closed-surface refusal (unknown action, user tab, bad input).
    Refused { reason: String },
    /// Per-run budget hard stop (independent of model output).
    BudgetExhausted { reason: String },
    /// Agent-PTY id names another (account, project, run).
    ForeignRun,
    /// Agent-PTY id unknown to the agent store.
    NotFound,
    /// Named cap refused an oversize capture/action (RP-U11/A-10).
    CapExceeded { cap: &'static str, detail: String },
    /// Agent-PTY backend spawn/write failure.
    Backend { reason: String },
}

impl fmt::Display for ActuationError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::UnavailableByPlatform { context, reason } => {
                write!(f, "unavailable-by-platform ({context}): {reason}")
            }
            Self::GateBlocked { gate } => write!(f, "browser gate {gate} blocked"),
            Self::NeedsApproval {
                reason, escalated, ..
            } => {
                if *escalated {
                    write!(f, "escalated approval required: {reason}")
                } else {
                    write!(f, "host approval required: {reason}")
                }
            }
            Self::Denied { key } => write!(f, "network approval denied for {}", key.display()),
            Self::PauseForHuman { reason } => write!(f, "paused for human: {reason}"),
            Self::Escalate { reason } => write!(f, "escalated: {reason}"),
            Self::Refused { reason } => write!(f, "refused: {reason}"),
            Self::BudgetExhausted { reason } => write!(f, "budget exhausted: {reason}"),
            Self::ForeignRun => write!(f, "agent PTY id belongs to a foreign run"),
            Self::NotFound => write!(f, "agent PTY id not found"),
            Self::CapExceeded { cap, detail } => write!(f, "cap exceeded ({cap}): {detail}"),
            Self::Backend { reason } => write!(f, "agent PTY backend: {reason}"),
        }
    }
}

impl std::error::Error for ActuationError {}

/// Convenience constructor for the recorded-finding refusal.
pub fn unavailable(context: &str, reason: &str) -> ActuationError {
    ActuationError::UnavailableByPlatform {
        context: context.to_owned(),
        reason: reason.to_owned(),
    }
}
