//! Dispatch of one parsed tool call (root/account come from the active
//! run, never from model arguments).

use super::super::super::actuation::agent_pty::RealAgentPtyBackend;
use super::super::super::actuation::{
    ActuationError, AgentPtyBackend, AgentPtyRef, ApprovalCache, BrowserAction, BrowserDispatcher,
    PageFacts, WorkspaceScope,
};
use super::super::super::checks;
use super::super::super::extensions::mcp::parse_qualified_name;
use super::super::super::{context, files, git, search, state::AgentPtyDispatch, state::CodeState};
use super::parse::{AgentPtySessionArg, ParsedCall, ToolArgs};
use super::plan::{plan_check, run_check};
use serde_json::json;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

fn to_value<T: serde::Serialize>(value: &T) -> Result<serde_json::Value, String> {
    serde_json::to_value(value).map_err(|e| e.to_string())
}

/// Dispatch one MCP call through the supervised client in `CodeState`.
///
/// `session_id` is the dispatch account (the stable per-account scope
/// the ticket path carries; no task/run id rides the ticket). The
/// supervisor enforces the exact (server x session x tool) grant and
/// the pinned generation internally — its refusal strings surface
/// verbatim as the tool error (no new wire fields).
///
/// Generation pinning: `Some(g)` pins `g` (a stale pin refuses with
/// the extensions "stale mcp generation" literal); `None` pins the
/// generation current at dispatch, looked up and called under the
/// same supervisor lock so the pin cannot race a swap. A
/// prepare-time pin would need ticket storage outside this seam —
/// see the wiring report.
pub fn dispatch_mcp(
    state: &CodeState,
    session_id: &str,
    qualified: &str,
    arguments: &serde_json::Value,
    expected_generation: Option<u64>,
) -> Result<serde_json::Value, String> {
    let (server, _tool) = parse_qualified_name(qualified)
        .ok_or_else(|| format!("not an mcp-qualified tool name: {qualified:?}"))?;
    state.with_mcp(|supervisor| {
        let Some(descriptor) = supervisor.descriptor(&server) else {
            return Err(format!(
                "mcp server {server:?} is not configured (no MCP servers are configured)"
            ));
        };
        let pin = expected_generation.or(descriptor.generation);
        supervisor.call_tool(session_id, qualified, arguments.clone(), pin)
    })
}

/// Dispatch one browser action through the gated T2 dispatcher.
/// Parse enforced the closed enum only; this seam never bypasses
/// `BrowserGate` — the dispatcher re-evaluates the seven V-12 gates
/// per call and refuses named `unavailable-by-platform` while any
/// gate is unpassed (all but g7 here), verbatim as the tool error.
pub fn dispatch_browser(action: &BrowserAction) -> Result<serde_json::Value, String> {
    let dispatcher = BrowserDispatcher::new(WorkspaceScope::Code);
    let result = dispatcher
        .execute(action, &ApprovalCache::new(), &PageFacts::default())
        .map_err(|e| e.to_string())?;
    to_value(&result)
}

fn agent_pty_now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

fn resolve_agent_pty(
    dispatch: &AgentPtyDispatch,
    session: &AgentPtySessionArg,
) -> Result<AgentPtyRef, String> {
    match session {
        AgentPtySessionArg::Ref(reference) => Ok(reference.clone()),
        AgentPtySessionArg::Id(id) => dispatch
            .refs
            .get(id)
            .cloned()
            .ok_or_else(|| ActuationError::NotFound.to_string()),
    }
}

/// Info fields for `actuationTurn` (`session`/`readiness`/`exited`).
fn agent_pty_info_fields(
    dispatch: &mut AgentPtyDispatch,
    session: &AgentPtyRef,
    prompt_marker: Option<&str>,
    now_ms: u64,
) -> Result<serde_json::Map<String, serde_json::Value>, String> {
    let info = dispatch
        .store
        .info(session, prompt_marker, now_ms)
        .map_err(|e| e.to_string())?;
    match to_value(&info)? {
        serde_json::Value::Object(fields) => Ok(fields),
        _ => Err("agent PTY info is not an object".to_owned()),
    }
}

fn run_agent_pty_op(
    dispatch: &mut AgentPtyDispatch,
    backend: &dyn AgentPtyBackend,
    account: &str,
    project: &Path,
    run: &str,
    call: &ParsedCall,
) -> Result<serde_json::Value, String> {
    let now_ms = agent_pty_now_ms();
    let err = |e: ActuationError| e.to_string();
    match &call.args {
        ToolArgs::AgentPtyOpen(_) => {
            let session = dispatch
                .store
                .open(backend, account, project.to_path_buf(), run, now_ms)
                .map_err(err)?;
            dispatch.refs.insert(session.id.clone(), session.clone());
            Ok(json!({"session": session}))
        }
        ToolArgs::AgentPtySend(a) => {
            let session = resolve_agent_pty(dispatch, &a.session)?;
            let sent = dispatch
                .store
                .send(&session, &a.input, now_ms)
                .map_err(err)?;
            let mut out = agent_pty_info_fields(dispatch, &session, None, now_ms)?;
            out.insert("sentBytes".into(), json!(sent));
            Ok(serde_json::Value::Object(out))
        }
        ToolArgs::AgentPtyRead(a) => {
            let session = resolve_agent_pty(dispatch, &a.session)?;
            let page = match a.max_lines {
                Some(n) => dispatch.store.read_page(&session, n, now_ms),
                None => dispatch.store.read_new(&session, now_ms),
            }
            .map_err(err)?;
            let marker = a.prompt_marker.as_deref();
            let mut out = agent_pty_info_fields(dispatch, &session, marker, now_ms)?;
            out.insert("page".into(), to_value(&page)?);
            Ok(serde_json::Value::Object(out))
        }
        ToolArgs::AgentPtyInterrupt(a) => {
            let session = resolve_agent_pty(dispatch, &a.session)?;
            let outcome = dispatch.store.interrupt(&session, now_ms).map_err(err)?;
            let mut out = agent_pty_info_fields(dispatch, &session, None, now_ms)?;
            out.insert("outcome".into(), to_value(&outcome)?);
            Ok(serde_json::Value::Object(out))
        }
        ToolArgs::AgentPtyClose(a) => {
            let session = resolve_agent_pty(dispatch, &a.session)?;
            let exit_code = dispatch.store.close(&session).map_err(err)?;
            dispatch.refs.remove(&session.id);
            Ok(json!({"session": session, "exited": true, "exitCode": exit_code}))
        }
        _ => Err(format!("{} is not an agent PTY tool", call.name)),
    }
}

/// Route one parsed agent-PTY call to the separate agent store
/// (real backend; account/root from the run, never model args; run
/// binding = active run id, `""` without a run per `dispatch_mcp`).
/// Store refusals surface verbatim as the tool error.
pub fn dispatch_agent_pty(
    state: &CodeState,
    root: &Path,
    account: &str,
    call: &ParsedCall,
) -> Result<serde_json::Value, String> {
    let run_id = state
        .with_run(|slot| {
            Ok(slot
                .as_ref()
                .map_or_else(String::new, |run| run.run_id.clone()))
        })
        .unwrap_or_default();
    state.with_agent_pty(|dispatch| {
        run_agent_pty_op(dispatch, &RealAgentPtyBackend, account, root, &run_id, call)
    })
}

/// Dispatch one parsed call (root/account come from the active run, never args).
pub fn dispatch(
    state: &CodeState,
    journal_dir: &Path,
    catalog: &checks::programs::Catalog,
    root: &Path,
    account: &str,
    call: &ParsedCall,
    call_id: &str,
) -> Result<serde_json::Value, String> {
    match &call.args {
        ToolArgs::ListFiles(a) => to_value(&files::list_at(root, a.path.as_deref())?),
        ToolArgs::ReadFile(a) => to_value(&files::read_at(root, &a.path)?),
        ToolArgs::ReadDocument(a) => to_value(&files::read_document_at(root, &a.path)?),
        ToolArgs::FindPaths(a) => {
            let cancel = std::sync::atomic::AtomicBool::new(false);
            to_value(&search::find_paths_at(
                root,
                &a.query,
                a.include.as_ref(),
                &cancel,
                0,
            )?)
        }
        ToolArgs::SearchFiles(a) | ToolArgs::ProjectMatches(a) => {
            let cancel = std::sync::atomic::AtomicBool::new(false);
            let overlay = state.overlay_for(account, root);
            to_value(&search::search_at(
                root,
                &a.query,
                a.mode.as_deref(),
                a.include.as_ref(),
                &overlay,
                &cancel,
                0,
            )?)
        }
        ToolArgs::GitStatus(_) => to_value(&git::summary::status_at(root)?),
        ToolArgs::ProjectContext(_) => to_value(&context::context_at(root)?),
        ToolArgs::StageDocument(a) => {
            let result = state.with_journal(account, root, journal_dir, |h| {
                files::stage_at(root, h, call_id, &a.path, a.content.clone())
            })?;
            to_value(&result)
        }
        ToolArgs::RunProjectCommand(a) => to_value(&run_check(
            state,
            root,
            &plan_check(catalog, a)?,
            a.writable,
        )?),
        ToolArgs::Mcp(a) => {
            // Post-ticket only (prepare already minted the single-use
            // ticket): re-parse the ticketed canonical arguments and
            // route to the supervisor with the current generation pinned.
            let arguments: serde_json::Value = serde_json::from_str(&a.arguments)
                .map_err(|e| format!("{} arguments invalid: {e}", call.name))?;
            dispatch_mcp(state, account, &call.name, &arguments, None)
        }
        ToolArgs::BrowserAction(a) => dispatch_browser(a),
        ToolArgs::AgentPtyOpen(_)
        | ToolArgs::AgentPtySend(_)
        | ToolArgs::AgentPtyRead(_)
        | ToolArgs::AgentPtyInterrupt(_)
        | ToolArgs::AgentPtyClose(_) => dispatch_agent_pty(state, root, account, call),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::code::execution::{begin_at, execute_at, prepare_at};
    use redchats_code_core::policy::{AgentMode, Decision, Permissions};
    use serde_json::Value;
    use std::sync::atomic::{AtomicU64, Ordering};

    type Catalog = checks::programs::Catalog;

    fn temp(tag: &str) -> std::path::PathBuf {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-actuation-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn ticket_output(
        state: &CodeState,
        root: &Path,
        catalog: &Catalog,
        call_id: &str,
        name: &str,
        args: &Value,
    ) -> Value {
        let prep = prepare_at(state, catalog, call_id, name, args).unwrap();
        let done = execute_at(
            state,
            root,
            catalog,
            &prep.ticket_id,
            Some(Decision::Once),
            None,
        )
        .unwrap();
        assert!(done.ok, "{name}: {:?}", done.error);
        done.output.unwrap()
    }

    fn begin(state: &CodeState, root: &Path) {
        let perms = Some(Permissions::new(true, true));
        begin_at(state, "acct", AgentMode::Build, perms, root).unwrap();
    }

    #[test]
    fn browser_refuses_unavailable_direct_and_via_ticket() {
        let direct = dispatch_browser(&BrowserAction::Snapshot).unwrap_err();
        assert!(direct.contains("unavailable-by-platform"), "{direct}");
        assert!(direct.contains("g1"), "{direct}");
        let root = temp("browser");
        let state = CodeState::new();
        begin(&state, &root);
        let catalog = Catalog::default();
        let prep = prepare_at(
            &state,
            &catalog,
            "c1",
            "browser_action",
            &json!({"action": {"kind": "snapshot"}}),
        )
        .unwrap();
        assert_eq!(prep.kind, "check");
        assert!(prep.needs_approval, "Build+run_checks still needs approval");
        let refused = execute_at(
            &state,
            &root,
            &catalog,
            &prep.ticket_id,
            Some(Decision::Once),
            None,
        )
        .unwrap();
        assert!(!refused.ok);
        let error = refused.error.unwrap();
        assert!(error.contains("unavailable-by-platform"), "{error}");
        assert!(error.contains("g1"), "{error}");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[cfg(unix)]
    #[test]
    fn agent_pty_ticket_flow_real_backend() {
        let root = temp("pty");
        let state = CodeState::new();
        begin(&state, &root);
        let catalog = Catalog::default();
        let opened = ticket_output(&state, &root, &catalog, "c1", "agent_pty_open", &json!({}));
        let session = opened["session"].clone();
        assert_eq!(session["cols"], 120);
        assert_eq!(session["rows"], 40);
        assert!(session["id"].as_str().unwrap().starts_with("agentpty-"));
        let by_ref = json!({"session": session});
        let by_id = json!({"session": session["id"]});
        let sent = ticket_output(
            &state,
            &root,
            &catalog,
            "c2",
            "agent_pty_send",
            &json!({"session": session, "input": "echo actuation-ok"}),
        );
        assert!(sent["sentBytes"].as_u64().unwrap() > 0);
        assert_eq!(sent["exited"], false);
        let mut seen = false;
        for step in 0..150 {
            let read = ticket_output(
                &state,
                &root,
                &catalog,
                &format!("r{step}"),
                "agent_pty_read",
                &by_id,
            );
            if read["page"]["text"]
                .as_str()
                .unwrap_or_default()
                .contains("actuation-ok")
            {
                seen = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        assert!(seen, "echo output seen via read tickets");
        let interrupted = ticket_output(
            &state,
            &root,
            &catalog,
            "c3",
            "agent_pty_interrupt",
            &by_ref,
        );
        assert_eq!(interrupted["outcome"], "foreground-interrupted");
        assert_eq!(interrupted["exited"], false, "interrupt is not close");
        let closed = ticket_output(&state, &root, &catalog, "c4", "agent_pty_close", &by_ref);
        assert_eq!(closed["exited"], true);
        let prep = prepare_at(&state, &catalog, "c5", "agent_pty_read", &by_ref).unwrap();
        let refused = execute_at(
            &state,
            &root,
            &catalog,
            &prep.ticket_id,
            Some(Decision::Once),
            None,
        )
        .unwrap();
        assert!(!refused.ok);
        assert!(
            refused.error.unwrap().contains("not found"),
            "closed id refuses named"
        );
        let _ = std::fs::remove_dir_all(&root);
    }
}
