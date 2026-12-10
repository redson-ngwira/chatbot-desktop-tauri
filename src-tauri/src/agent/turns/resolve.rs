//! Turn model/cwd resolution helpers (extracted from `turns.rs`
//! for the size budget).

use std::path::PathBuf;

/// Model string stamped on the [`TurnContext`](redchats_agent_core::session::TurnContext):
/// the caller's override, else empty. No model name is invented
/// here: the gateway client (the only model provider, since
/// 2026-12-09) resolves its model from `/api/session` when no
/// override is stamped.
pub(crate) fn resolve_ctx_model(model: Option<String>) -> String {
    model
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_default()
}

/// Resolve an explicit cwd arg (or the process cwd when blank).
/// Session-root binding lives in `cwd::resolve_send_cwd`.
pub(crate) fn resolve_cwd(cwd: &str) -> PathBuf {
    if cwd.trim().is_empty() {
        std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
    } else {
        PathBuf::from(cwd)
    }
}
