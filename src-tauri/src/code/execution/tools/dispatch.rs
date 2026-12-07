//! Dispatch of one parsed tool call (root/account come from the active
//! run, never from model arguments).

use super::super::super::checks;
use super::super::super::extensions::mcp::parse_qualified_name;
use super::super::super::{context, files, git, search, state::CodeState};
use super::parse::{ParsedCall, ToolArgs};
use super::plan::{plan_check, run_check};
use std::path::Path;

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
    }
}
