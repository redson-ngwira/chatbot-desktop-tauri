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
    pub cwd: PathBuf,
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
            cwd: PathBuf::from("/tmp/work"),
        };
        assert_eq!(ctx.turn_id, 3);
        assert_eq!(ctx.thread_id, "new-chat-1");
        assert_eq!(ctx.model, "model-a");
        assert_eq!(ctx.approval_mode, ApprovalMode::Allowlist);
        assert_eq!(ctx.cwd, PathBuf::from("/tmp/work"));
    }
}
