//! Cooperative turn cancellation and the pre-edit checkpoint hook.
//!
//! Neither mechanism preempts work: [`TurnCancel`] is a flag the
//! loop reads at deterministic seams (before a model round, after a
//! round completes, and before each tool call), and
//! [`BeforeEditHook`] is a host-supplied callback invoked before an
//! edit tool writes. A blocked syscall or an in-flight model request
//! is never interrupted by this module — the host may cancel a turn
//! but the running call is allowed to settle before the loop stops.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

/// One turn's cooperative cancel flag. Cloneable so the host can
/// keep the command-side handle while the blocking turn owns another.
#[derive(Clone, Debug, Default)]
pub struct TurnCancel(Arc<AtomicBool>);

impl TurnCancel {
    pub(crate) fn flag(&self) -> &AtomicBool {
        &self.0
    }

    /// A fresh, un-cancelled signal.
    pub fn new() -> Self {
        Self(Arc::new(AtomicBool::new(false)))
    }

    /// Wrap a host-owned flag (e.g. the session cancel registry in
    /// Tauri state) so loop seams and the host command share one
    /// atomic: the host flips its own `Arc<AtomicBool>`, the loop
    /// reads through this handle.
    pub fn from_flag(flag: Arc<AtomicBool>) -> Self {
        Self(flag)
    }

    /// Request cancellation. Idempotent: every later check observes
    /// the same request, and a second call cannot un-cancel a turn.
    pub fn cancel(&self) {
        self.0.store(true, Ordering::SeqCst);
    }

    /// Whether cancellation has been requested at this seam.
    pub fn is_cancelled(&self) -> bool {
        self.0.load(Ordering::SeqCst)
    }
}

/// Host callback run before an edit tool writes a project file. The
/// argument is the tool's project-relative `path`; returning `Err`
/// refuses the edit (the detail becomes an `error` tool message) and
/// nothing is written. Hosts use this to take a checkpoint snapshot.
pub type BeforeEditHook = Arc<dyn Fn(&str) -> Result<(), String> + Send + Sync>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cancel_is_sticky_and_shared_by_clones() {
        let signal = TurnCancel::new();
        let other = signal.clone();
        assert!(!signal.is_cancelled());
        other.cancel();
        assert!(signal.is_cancelled(), "clone must observe the request");
        other.cancel();
        assert!(signal.is_cancelled(), "cancel is idempotent, not a toggle");
    }

    #[test]
    fn default_signal_starts_uncancelled() {
        assert!(!TurnCancel::default().is_cancelled());
    }
}
