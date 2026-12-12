//! Turn context: the immutable snapshot a single turn runs against.
//!
//! [`TurnContext`] is handed out by
//! [`SessionService::begin_turn`](super::SessionService::begin_turn);
//! it carries no behaviour beyond the snapshot itself.
//!
//! [`ApprovalMode`] is the canonical config type from
//! `redchats-config`, re-exported here so turn call sites don't
//! need a second crate dependency just for the mode axis.

use std::path::PathBuf;

pub use redchats_config::ApprovalMode;

/// Composer mode captured by the host at the start of a turn.
///
/// This is an execution boundary as well as a prompt hint: read-only
/// modes are enforced by tool dispatch, even when a gateway model
/// requests a write-capable tool.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TurnMode {
    /// Normal code/build mode.
    #[default]
    Code,
    /// Read-only questions and exploration.
    Ask,
    /// Read-only implementation planning.
    Plan,
    /// Read-only diagnosis.
    Debug,
    /// Delegation-enabled build mode.
    Multitask,
    /// Internal file-editing worker bound to an isolated worktree.
    WorktreeWorker,
}

impl TurnMode {
    /// Parse the stable composer wire value. Missing values are handled
    /// by the caller as [`TurnMode::Code`]; unknown values are errors.
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "code" => Some(Self::Code),
            "ask" => Some(Self::Ask),
            "plan" => Some(Self::Plan),
            "debug" => Some(Self::Debug),
            "multitask" => Some(Self::Multitask),
            _ => None,
        }
    }

    pub const fn user_label(self) -> Option<&'static str> {
        match self {
            Self::Code => Some("code"),
            Self::Ask => Some("ask"),
            Self::Plan => Some("plan"),
            Self::Debug => Some("debug"),
            Self::Multitask => Some("multitask"),
            Self::WorktreeWorker => None,
        }
    }

    /// Whether this mode may modify the workspace or delegate to an
    /// agent that can. Yolo/approval settings cannot override this.
    pub const fn permits_mutations(self) -> bool {
        matches!(self, Self::Code | Self::Multitask)
    }

    /// Stable wire spelling used in diagnostics.
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Code => "code",
            Self::Ask => "ask",
            Self::Plan => "plan",
            Self::Debug => "debug",
            Self::Multitask => "multitask",
            Self::WorktreeWorker => "worktree-worker",
        }
    }
}

/// One to-do carried into a plan-build turn (initial state).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlanBuildTodo {
    pub text: String,
    /// pending | in-progress | completed
    pub status: String,
}

/// Active plan build for this turn: the turn loop appends the
/// `Build` progress segment after the user message and the host
/// `todo_write` tool updates it (and the saved plan) in place.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlanBuildInfo {
    /// Saved-plan key (`plan-doc-…`); empty when the plan has no
    /// host document (store updates are then skipped).
    pub plan_id: String,
    pub build_id: String,
    pub title: String,
    pub todos: Vec<PlanBuildTodo>,
}

/// Snapshot of everything one turn needs at its start.
///
/// `turn_id` is monotonic per `SessionService` (starting at 1), not
/// per thread: ids are deterministic in tests because allocation
/// needs `&mut self` rather than an atomic or a wall clock.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TurnContext {
    pub turn_id: u64,
    pub thread_id: String,
    pub model: String,
    pub approval_mode: ApprovalMode,
    pub mode: TurnMode,
    pub cwd: PathBuf,
    /// Optional model override for spawned `explore` subagents
    /// (Settings > Models); None/`Default` inherits `model`.
    pub subagent_model: Option<String>,
    /// Present only on a plan Build turn (see [`PlanBuildInfo`]).
    pub plan_build: Option<PlanBuildInfo>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn approval_mode_spellings_and_default() {
        assert_eq!(ApprovalMode::AutoReview.as_str(), "auto-review");
        assert_eq!(ApprovalMode::Allowlist.as_str(), "allowlist");
        assert_eq!(ApprovalMode::RunEverything.as_str(), "run-everything");
        assert_eq!(ApprovalMode::default(), ApprovalMode::AutoReview);
    }

    #[test]
    fn turn_context_carries_the_snapshot_fields() {
        let ctx = TurnContext {
            turn_id: 3,
            thread_id: "new-chat-1".into(),
            model: "model-a".into(),
            approval_mode: ApprovalMode::Allowlist,
            mode: TurnMode::Plan,
            cwd: PathBuf::from("/tmp/work"),
            subagent_model: None,
            plan_build: None,
        };
        assert_eq!(ctx.turn_id, 3);
        assert_eq!(ctx.thread_id, "new-chat-1");
        assert_eq!(ctx.model, "model-a");
        assert_eq!(ctx.approval_mode, ApprovalMode::Allowlist);
        assert_eq!(ctx.mode, TurnMode::Plan);
        assert_eq!(ctx.cwd, PathBuf::from("/tmp/work"));
    }
}
