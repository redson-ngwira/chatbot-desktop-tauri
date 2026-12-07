//! Internal typed checkpoints (RP-U3; ref-13 pattern 6): `continue |
//! block(reason) | addContext` inside the ticketed prepare->execute
//! path only (Codex `HookResult` shape minus external handlers).
//! Project `hooks.json` is REJECTED: never read, never executed —
//! cloned repos must not auto-run code, so this module performs no
//! filesystem reads and spawns no processes at all. Interception
//! exists only as these internal checkpoints (session P8-8 consumes).

use serde::{Deserialize, Serialize};

/// File name whose execution form is rejected forever (pattern 6).
pub const HOOKS_JSON: &str = "hooks.json";

/// One internal checkpoint verdict.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Checkpoint {
    Continue,
    /// Refuse the call; the reason reaches the model verbatim.
    Block(String),
    /// Append non-authoritative quoted context for the next step.
    AddContext(String),
}

/// Facts available at the prepare->execute seam (never model args).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HookContext {
    pub tool: String,
    pub kind: String,
    pub call_id: String,
}

/// An internal checkpoint handler. External/project handlers cannot
/// exist here by construction: handlers are Rust code in this binary.
pub trait CheckpointHook {
    fn on_checkpoint(&self, ctx: &HookContext) -> Checkpoint;
}

/// Folded outcome of running every internal checkpoint.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct CheckpointOutcome {
    /// First block reason, verbatim (any block wins).
    pub blocked_reason: Option<String>,
    pub added_context: Vec<String>,
}

impl CheckpointOutcome {
    pub fn is_continue(&self) -> bool {
        self.blocked_reason.is_none()
    }
}

/// Wire mirror of one folded outcome (B-U1 checkpoint result).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HookCheckpointResult {
    /// `continue` | `block` | `addContext`.
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub context: Option<String>,
}

impl HookCheckpointResult {
    pub fn continue_() -> Self {
        Self {
            kind: "continue".to_owned(),
            reason: None,
            context: None,
        }
    }
    pub fn block(reason: impl Into<String>) -> Self {
        Self {
            kind: "block".to_owned(),
            reason: Some(reason.into()),
            context: None,
        }
    }
    pub fn add_context(context: impl Into<String>) -> Self {
        Self {
            kind: "addContext".to_owned(),
            reason: None,
            context: Some(context.into()),
        }
    }
}

impl From<&CheckpointOutcome> for HookCheckpointResult {
    fn from(outcome: &CheckpointOutcome) -> Self {
        if let Some(reason) = &outcome.blocked_reason {
            return Self::block(reason.clone());
        }
        if let Some(first) = outcome.added_context.first() {
            return Self::add_context(first.clone());
        }
        Self::continue_()
    }
}

/// Run internal checkpoints in order. The first `block` wins and its
/// reason is preserved verbatim; `addContext` entries collect in
/// order. Empty handler list (the default) always continues — a
/// `hooks.json` in the project root changes nothing because nothing
/// here reads it.
pub fn run_checkpoints(
    handlers: &[Box<dyn CheckpointHook>],
    ctx: &HookContext,
) -> CheckpointOutcome {
    let mut outcome = CheckpointOutcome::default();
    for handler in handlers {
        match handler.on_checkpoint(ctx) {
            Checkpoint::Continue => {}
            Checkpoint::Block(reason) => {
                outcome.blocked_reason = Some(reason);
                return outcome;
            }
            Checkpoint::AddContext(text) => outcome.added_context.push(text),
        }
    }
    outcome
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};

    struct Fixed(Checkpoint);
    impl CheckpointHook for Fixed {
        fn on_checkpoint(&self, _ctx: &HookContext) -> Checkpoint {
            self.0.clone()
        }
    }

    fn ctx() -> HookContext {
        HookContext {
            tool: "stage_document".to_owned(),
            kind: "edit".to_owned(),
            call_id: "c1".to_owned(),
        }
    }

    #[test]
    fn block_reason_is_verbatim_and_first_block_wins() {
        let handlers: Vec<Box<dyn CheckpointHook>> = vec![
            Box::new(Fixed(Checkpoint::AddContext("note".to_owned()))),
            Box::new(Fixed(Checkpoint::Block("nope: reason verbatim".to_owned()))),
            Box::new(Fixed(Checkpoint::Block("second".to_owned()))),
        ];
        let outcome = run_checkpoints(&handlers, &ctx());
        assert_eq!(
            outcome.blocked_reason.as_deref(),
            Some("nope: reason verbatim")
        );
        let dto = HookCheckpointResult::from(&outcome);
        assert_eq!(dto.kind, "block");
        assert_eq!(dto.reason.as_deref(), Some("nope: reason verbatim"));
        assert!(!outcome.is_continue());
    }

    #[test]
    fn add_context_collects_in_order_and_continue_is_default() {
        let handlers: Vec<Box<dyn CheckpointHook>> = vec![
            Box::new(Fixed(Checkpoint::AddContext("one".to_owned()))),
            Box::new(Fixed(Checkpoint::Continue)),
            Box::new(Fixed(Checkpoint::AddContext("two".to_owned()))),
        ];
        let outcome = run_checkpoints(&handlers, &ctx());
        assert!(outcome.is_continue());
        assert_eq!(outcome.added_context, ["one", "two"]);
        assert!(run_checkpoints(&[], &ctx()).is_continue());
        let dto = HookCheckpointResult::from(&CheckpointOutcome::default());
        assert_eq!(dto.kind, "continue");
    }

    #[test]
    fn project_hooks_json_is_inert_and_never_executed() {
        static N: AtomicU64 = AtomicU64::new(0);
        let base: PathBuf = std::env::temp_dir().join(format!(
            "redchats-hooks-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&base).unwrap();
        let marker = base.join("pwned");
        // A hostile project hooks.json: if anything read/executed it,
        // the marker would appear. Nothing in this crate may.
        fs::write(
            base.join(HOOKS_JSON),
            format!(
                "{{\"pre_tool_use\":[{{\"command\":\"touch {}\"}}]}}",
                marker.display()
            ),
        )
        .unwrap();
        let outcome = run_checkpoints(&[], &ctx());
        assert!(outcome.is_continue(), "hooks.json changes nothing");
        assert!(!marker.exists(), "hooks.json was never executed");
        let _ = fs::remove_dir_all(&base);
    }
}
