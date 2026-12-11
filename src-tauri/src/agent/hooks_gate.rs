//! Folder `hooks.json` gate for ticket tool execution (P2).
//!
//! Config discovery mirrors the home layout: project
//! `.redchats/hooks.json`, then `.cursor/hooks.json`, then plugin
//! `hooks.json` files, then the same under `~/.redchats/` and
//! `~/.cursor/`. Execution uses the `redchats-hooks` runner
//! (fail-closed): `preToolUse` runs before every dispatched tool,
//! `beforeShellExecution` additionally before shell tools, and
//! `postToolUse`/`postToolUseFailure` afterwards (messages only —
//! a post hook cannot un-run a tool). A malformed hooks file or a
//! spawn failure denies (fail-closed), matching the crate contract.
//!
//! Trust: hook commands are workspace/user configuration the user
//! placed in their own folders; running them is the explicit
//! purpose of the feature (same trust as Cursor hooks).

use std::path::{Path, PathBuf};

use redchats_hooks::discovery::{HookConfig, HookEvent, load_from_paths};
use redchats_hooks::execution::{HookDecision, HookRunner};

/// Gate verdict before dispatch.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GateDecision {
    Allow { messages: Vec<String> },
    Deny { reason: String },
}

/// Home directory without an AppHandle (env-based; execute path
/// has no Tauri handle). `HOME` first, then `USERPROFILE`.
pub fn env_home() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("USERPROFILE").filter(|value| !value.is_empty()).map(PathBuf::from))
}

fn plugin_hook_files(base: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for parent in [base.join("plugins/local"), base.join("plugins/cache"), base.join("plugins")] {
        let Ok(entries) = std::fs::read_dir(&parent) else { continue };
        let mut dirs: Vec<PathBuf> = entries.flatten().map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        dirs.sort();
        // One level of marketplace nesting: <plugin>/<marketplace>/hooks.json
        for dir in dirs {
            let direct = dir.join("hooks.json");
            if direct.is_file() {
                out.push(direct);
            }
            if let Ok(sub) = std::fs::read_dir(&dir) {
                let mut nested: Vec<PathBuf> = sub.flatten().map(|e| e.path().join("hooks.json"))
                    .filter(|p| p.is_file())
                    .collect();
                nested.sort();
                out.extend(nested);
            }
        }
    }
    out
}

/// Ordered hooks.json search paths for a project root + home.
pub fn hook_paths(root: &Path, home: Option<&Path>) -> Vec<PathBuf> {
    let mut paths = vec![
        root.join(".redchats/hooks.json"),
        root.join(".cursor/hooks.json"),
    ];
    paths.extend(plugin_hook_files(&root.join(".redchats")));
    if let Some(home) = home {
        paths.push(home.join(".redchats/hooks.json"));
        paths.push(home.join(".cursor/hooks.json"));
        paths.extend(plugin_hook_files(&home.join(".redchats")));
    }
    paths
}

fn load(root: &Path, home: Option<&Path>) -> Result<HookConfig, String> {
    load_from_paths(&hook_paths(root, home)).map_err(|e| format!("hooks config refused: {e}"))
}

fn run_chain(
    config: &HookConfig,
    event: HookEvent,
    payload: &str,
) -> Result<Vec<String>, String> {
    match HookRunner::new().run_hooks(config, event, payload) {
        Ok(outcome) if outcome.is_allowed() => Ok(outcome.messages),
        Ok(outcome) => Err(deny_reason(event, &outcome)),
        Err(error) => Err(format!("hook execution failed (fail-closed): {error}")),
    }
}

fn deny_reason(event: HookEvent, outcome: &redchats_hooks::execution::HookOutcome) -> String {
    let detail = outcome.messages.join("; ");
    match &outcome.denied_by {
        Some(command) => format!(
            "denied by {} hook `{}`{}",
            event.as_str(),
            command,
            if detail.is_empty() { String::new() } else { format!(": {detail}") }
        ),
        None => format!("denied by {} hook{}", event.as_str(), if detail.is_empty() { String::new() } else { format!(": {detail}") }),
    }
}

/// Pre-dispatch gate: deny wins and the tool never runs.
pub fn pre_tool_gate(
    root: &Path,
    home: Option<&Path>,
    tool: &str,
    args_json: &str,
    command: Option<&str>,
) -> GateDecision {
    let config = match load(root, home) {
        Ok(config) => config,
        Err(reason) => return GateDecision::Deny { reason },
    };
    if config.hooks_for_event(HookEvent::PreToolUse).is_empty()
        && config.hooks_for_event(HookEvent::BeforeShellExecution).is_empty()
    {
        return GateDecision::Allow { messages: Vec::new() };
    }
    let payload = serde_json::json!({
        "tool": tool, "args": serde_json::from_str::<serde_json::Value>(args_json).unwrap_or(serde_json::Value::Null),
        "command": command,
    })
    .to_string();
    let mut messages = Vec::new();
    let shell = matches!(tool, "shell" | "run_project_command");
    let events: &[HookEvent] = if shell {
        &[HookEvent::BeforeShellExecution, HookEvent::PreToolUse]
    } else {
        &[HookEvent::PreToolUse]
    };
    for event in events {
        match run_chain(&config, *event, &payload) {
            Ok(found) => messages.extend(found),
            Err(reason) => return GateDecision::Deny { reason },
        }
    }
    GateDecision::Allow { messages }
}

/// Post-dispatch hook messages (best-effort; never changes outcome).
pub fn post_tool_messages(
    root: &Path,
    home: Option<&Path>,
    tool: &str,
    args_json: &str,
    ok: bool,
) -> Vec<String> {
    let Ok(config) = load(root, home) else { return Vec::new() };
    let event = if ok { HookEvent::PostToolUse } else { HookEvent::PostToolUseFailure };
    if config.hooks_for_event(event).is_empty() {
        return Vec::new();
    }
    let payload = serde_json::json!({
        "tool": tool, "args": serde_json::from_str::<serde_json::Value>(args_json).unwrap_or(serde_json::Value::Null),
        "ok": ok,
    })
    .to_string();
    match HookRunner::new().run_hooks(&config, event, &payload) {
        Ok(outcome) => {
            let mut messages = outcome.messages;
            if outcome.decision == HookDecision::Deny {
                messages.push(format!("note: {} hook denied after execution (tool already ran)", event.as_str()));
            }
            messages
        }
        Err(error) => vec![format!("post-tool hook failed: {error}")],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp(tag: &str) -> PathBuf {
        static COUNTER: AtomicU64 = AtomicU64::new(0);
        let n = COUNTER.fetch_add(1, Ordering::Relaxed);
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos()).unwrap_or(0);
        let path = std::env::temp_dir().join(format!("redchats-hooks-gate-{tag}-{}-{nanos}-{n}", std::process::id()));
        std::fs::create_dir_all(path.join(".redchats")).expect("temp project");
        path
    }

    fn write_hooks(root: &Path, body: &str) {
        std::fs::write(root.join(".redchats/hooks.json"), body).expect("write hooks");
    }

    #[test]
    fn no_config_allows() {
        let root = temp("none");
        assert_eq!(pre_tool_gate(&root, None, "read_file", "{}", None), GateDecision::Allow { messages: Vec::new() });
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn allow_hook_passes_and_deny_hook_blocks() {
        let root = temp("allow");
        write_hooks(&root, r#"{"version":1,"hooks":{"preToolUse":[{"command":"true"}]}}"#);
        assert!(matches!(pre_tool_gate(&root, None, "read_file", "{}", None), GateDecision::Allow { .. }));
        write_hooks(&root, r#"{"version":1,"hooks":{"preToolUse":[{"command":"printf '{\"permission\":\"deny\",\"user_message\":\"no tools\"}'"}]}}"#);
        match pre_tool_gate(&root, None, "read_file", "{}", None) {
            GateDecision::Deny { reason } => assert!(reason.contains("no tools"), "{reason}"),
            other => panic!("expected deny, got {other:?}"),
        }
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn malformed_config_denies_fail_closed() {
        let root = temp("bad");
        write_hooks(&root, "{not json");
        assert!(matches!(pre_tool_gate(&root, None, "read_file", "{}", None), GateDecision::Deny { .. }));
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn shell_event_runs_before_pre_tool_use() {
        let root = temp("shell");
        write_hooks(&root, r#"{"version":1,"hooks":{"beforeShellExecution":[{"command":"printf '{\"permission\":\"deny\",\"agent_message\":\"shell blocked\"}'"}]}}"#);
        // Not a shell tool: beforeShellExecution does not apply.
        assert!(matches!(pre_tool_gate(&root, None, "read_file", "{}", None), GateDecision::Allow { .. }));
        match pre_tool_gate(&root, None, "shell", "{}", Some("ls")) {
            GateDecision::Deny { reason } => assert!(reason.contains("shell blocked"), "{reason}"),
            other => panic!("expected deny, got {other:?}"),
        }
        std::fs::remove_dir_all(&root).ok();
    }
}
