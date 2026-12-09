//! Turn model/cwd resolution helpers (extracted from `turns.rs`
//! for the size budget).

use std::path::PathBuf;

/// Model string stamped on the [`TurnContext`](redchats_agent_core::session::TurnContext):
/// the caller's override, else (env-provider turns only)
/// `REDCHATS_AGENT_MODEL`, else empty. No model name is invented
/// here: gateway turns stamp empty and the gateway client resolves
/// its model from `/api/session`; env-provider turns without a
/// configured model fail honestly in the client builder.
pub(crate) fn resolve_ctx_model(model: Option<String>, env_provider: bool) -> String {
    if let Some(model) = model.filter(|value| !value.trim().is_empty()) {
        return model;
    }
    if env_provider {
        return std::env::var("REDCHATS_AGENT_MODEL")
            .ok()
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_default();
    }
    String::new()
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
