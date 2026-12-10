//! Send-cwd resolution with session-root binding (extracted from
//! `turns.rs` for the size budget; see `turns.rs` module docs).

use std::path::PathBuf;

use redchats_agent_core::tools::handlers::ToolHandlers;

use super::resolve::resolve_cwd;
use crate::agent::host::validate_root_dir;
use crate::agent::state::AgentState;

/// Effective working directory for one send, applying the session
/// root binding rule (sidebar grouping depends on it):
///
/// - a session that already has a `root` always runs there — the
///   stored root is authoritative, so a differing `cwd` arg can
///   never silently redirect tools into another folder;
/// - a rootless session sent with a non-empty `cwd` binds that
///   (validated, canonical) folder as its root, first send wins;
/// - a rootless session with an empty `cwd` stays rootless and runs
///   in the process cwd (nothing was chosen, nothing is claimed).
///
/// Returns the directory plus whether this call newly bound the
/// root (callers persist then). Errors are honest: unknown session,
/// or a root/cwd that is not an existing directory.
pub(crate) fn resolve_send_cwd(
    state: &AgentState,
    session_id: &str,
    cwd: &str,
) -> Result<(PathBuf, bool), String> {
    let existing_root = {
        let sessions = state.lock_sessions()?;
        let Some(thread) = sessions.engine().get(session_id) else {
            return Err("session not found".to_owned());
        };
        thread.root.clone()
    };
    if let Some(root) = existing_root {
        let path = PathBuf::from(&root);
        ToolHandlers::new(path.clone()).map_err(|error| error.to_string())?;
        let canonical = validate_root_dir(&path)?;
        return Ok((canonical, false));
    }
    if cwd.trim().is_empty() {
        return Ok((resolve_cwd(cwd), false));
    }
    let requested = PathBuf::from(cwd);
    // ToolHandlers first: its "path not found" wording is the
    // established missing-cwd error on this surface.
    ToolHandlers::new(requested.clone()).map_err(|error| error.to_string())?;
    let canonical = validate_root_dir(&requested)?;
    let canonical_text = canonical.to_string_lossy().into_owned();
    let bound = {
        let mut sessions = state.lock_sessions()?;
        sessions.bind_root_if_absent(session_id, &canonical_text)
    };
    Ok((canonical, bound))
}
