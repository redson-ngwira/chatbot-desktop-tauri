//! Tool dispatch for prepared tickets: argument extraction and
//! handler invocation, mirroring `turn_loop::dispatch` semantics
//! (same invalid-args wording, same `wrote … bytes` / `edited …`
//! confirmations, same shell output flattening) but returning
//! `ToolResult`-shaped outcomes instead of chat tool rows.

use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::{Value, json};

use redchats_agent_core::guardian::Guardian;
use redchats_agent_core::session::turn_loop::MAX_TOOL_DETAIL_CHARS;
use redchats_agent_core::tools::handlers::{ShellOutcome, ToolError, ToolHandlers};
use redchats_code_core::policy::ApprovalOutcome;
use redchats_config::AgentConfig;
use redchats_execpolicy_rules::{Decision as ExecDecision, Policy};
use redchats_file_search::GrepMatch;
use redchats_code_review::{JournalHandle, StageOutcome};
use redchats_protocol::Decision;

use super::{check_command, guardian_default, string_field};
use crate::agent::catalog;
use crate::agent::files;
use crate::agent::git;
use crate::agent::search;
use crate::agent::state::TicketRecord;

/// What one dispatched ticket produced. `outcome` overrides the
/// default approval verdict only for shell policy outcomes
/// (needs-approval/forbidden from the handler).
pub(super) struct DispatchResult {
    pub(super) ok: bool,
    pub(super) output: Option<Value>,
    pub(super) error: Option<String>,
    pub(super) outcome: Option<ApprovalOutcome>,
}

fn ok_text(text: String) -> DispatchResult {
    DispatchResult {
        ok: true,
        output: Some(Value::String(text)),
        error: None,
        outcome: None,
    }
}

fn err_text(error: String) -> DispatchResult {
    DispatchResult {
        ok: false,
        output: None,
        error: Some(error),
        outcome: None,
    }
}

fn invalid_args(detail: String) -> DispatchResult {
    err_text(ToolError::InvalidArgs { detail }.to_string())
}

/// Successful host payload, serialised verbatim as the tool output
/// (the `*_inner` wire shapes the TS ports already consume).
fn ok_json<T: Serialize>(value: T) -> DispatchResult {
    match serde_json::to_value(value) {
        Ok(output) => DispatchResult {
            ok: true,
            output: Some(output),
            error: None,
            outcome: None,
        },
        Err(error) => err_text(error.to_string()),
    }
}

/// Optional string-array field: absent/`null` is `None`; a JSON
/// array of strings is `Some`; anything else is an error detail.
fn string_vec_field(args: &Value, field: &str) -> Result<Option<Vec<String>>, String> {
    match args.get(field) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Array(items)) => items
            .iter()
            .map(|item| {
                item.as_str()
                    .map(str::to_owned)
                    .ok_or_else(|| format!("\"{field}\" must be an array of strings"))
            })
            .collect::<Result<Vec<_>, _>>()
            .map(Some),
        Some(_) => Err(format!("\"{field}\" must be an array of strings")),
    }
}

/// Run a shell command through the policy-gated handler. Approved
/// runs bypass the prompt: empty policy + allow-all classifier (the
/// handler still splits words and refuses empty/unparseable input).
pub(super) fn run_shell(
    handlers: &ToolHandlers,
    command: &str,
    guardian: &Guardian,
    approved: bool,
) -> ShellOutcome {
    if approved {
        handlers.shell_tool(command, &Policy::empty(), |_| ExecDecision::Allow)
    } else {
        handlers.shell_tool(command, &guardian.policy, |words: &[String]| {
            guardian.classifier_decision(words)
        })
    }
}

/// Shared `shell` / `run_project_command` execution: guardian
/// policy gate inside [`run_shell`], flattened outcome shape
/// (`{stdout, stderr, code}` output, formatted error on failure).
fn dispatch_shell_command(
    handlers: &ToolHandlers,
    command: &str,
    decision: Option<Decision>,
) -> DispatchResult {
    let approved = matches!(decision, Some(Decision::Once | Decision::Always));
    match run_shell(handlers, command, &guardian_default(), approved) {
        ShellOutcome::Executed {
            stdout,
            stderr,
            code,
        } => {
            let ok = code == Some(0);
            DispatchResult {
                ok,
                output: Some(json!({
                    "stdout": stdout,
                    "stderr": stderr,
                    "code": code,
                })),
                error: if ok {
                    None
                } else {
                    Some(format_executed(&stdout, &stderr, code))
                },
                outcome: None,
            }
        }
        ShellOutcome::NeedsApproval { reason, .. } => DispatchResult {
            ok: false,
            output: None,
            error: Some(reason),
            outcome: Some(ApprovalOutcome::Declined),
        },
        ShellOutcome::Forbidden { reason, .. } => DispatchResult {
            ok: false,
            output: None,
            error: Some(format!("forbidden: {reason}")),
            outcome: Some(ApprovalOutcome::Forbidden),
        },
        // Nothing ran (no direct-host fallback); fail closed.
        ShellOutcome::SandboxUnavailable { reason } => DispatchResult {
            ok: false,
            output: None,
            error: Some(format!("sandbox unavailable: {reason}")),
            outcome: Some(ApprovalOutcome::Forbidden),
        },
    }
}

pub(super) fn dispatch_prepared(
    ticket: &TicketRecord,
    args: &Value,
    root: &str,
    decision: Option<Decision>,
    journal: Option<&(String, PathBuf)>,
) -> DispatchResult {
    let handlers = match ToolHandlers::try_sandboxed_from_config(
        PathBuf::from(root),
        &AgentConfig::default(),
        &[],
    ) {
        Ok(handlers) => handlers,
        Err(error) => return err_text(error.to_string()),
    };
    match ticket.tool.as_str() {
        "read_file" => {
            let Some(path) = string_field(args, "path") else {
                return invalid_args("read_file requires a string \"path\"".to_owned());
            };
            let start = match u64_field(args, "start") {
                Ok(start) => start,
                Err(detail) => return invalid_args(detail),
            };
            let end = match u64_field(args, "end") {
                Ok(end) => end,
                Err(detail) => return invalid_args(detail),
            };
            match handlers.read_file(&path, start, end) {
                Ok(content) => ok_text(content),
                Err(error) => err_text(error.to_string()),
            }
        }
        "write_file" => {
            let (Some(path), Some(content)) =
                (string_field(args, "path"), string_field(args, "content"))
            else {
                return invalid_args(
                    "write_file requires string \"path\" and \"content\"".to_owned(),
                );
            };
            let bytes = content.len();
            match handlers.write_file(&path, &content) {
                Ok(()) => ok_text(format!("wrote {path} ({bytes} bytes)")),
                Err(error) => err_text(error.to_string()),
            }
        }
        "edit_file" => {
            let (Some(path), Some(find), Some(replace)) = (
                string_field(args, "path"),
                string_field(args, "find"),
                string_field(args, "replace"),
            ) else {
                return invalid_args(
                    "edit_file requires string \"path\", \"find\", and \"replace\"".to_owned(),
                );
            };
            match handlers.edit_file(&path, &find, &replace) {
                Ok(()) => ok_text(format!("edited {path}")),
                Err(error) => err_text(error.to_string()),
            }
        }
        "grep" => {
            let Some(pattern) =
                string_field(args, "pattern").or_else(|| string_field(args, "query"))
            else {
                return invalid_args("grep requires a string \"pattern\"".to_owned());
            };
            match handlers.grep_tool(&pattern) {
                Ok(matches) => ok_text(format_grep_matches(&matches)),
                Err(error) => err_text(error.to_string()),
            }
        }
        "glob" => {
            let Some(pattern) =
                string_field(args, "pattern").or_else(|| string_field(args, "path"))
            else {
                return invalid_args("glob requires a string \"pattern\"".to_owned());
            };
            match handlers.glob_tool(&pattern) {
                Ok(paths) => ok_text(
                    paths
                        .iter()
                        .map(|path| path.display().to_string())
                        .collect::<Vec<_>>()
                        .join("\n"),
                ),
                Err(error) => err_text(error.to_string()),
            }
        }
        // --- TS Code-catalogue tools (root from the run) ---
        "list_files" => {
            let path = string_field(args, "path");
            if args.get("path").is_some_and(|v| !v.is_null()) && path.is_none() {
                return invalid_args("list_files requires a string \"path\"".to_owned());
            }
            match files::list_inner(Path::new(root), path.as_deref()) {
                Ok(entries) => ok_json(entries),
                Err(error) => err_text(error),
            }
        }
        "read_document" => {
            let Some(path) = string_field(args, "path") else {
                return invalid_args("read_document requires a string \"path\"".to_owned());
            };
            match files::read_document_inner(Path::new(root), &path) {
                Ok(document) => ok_json(document),
                Err(error) => err_text(error),
            }
        }
        "find_paths" => {
            let Some(query) = string_field(args, "query").or_else(|| string_field(args, "pattern"))
            else {
                return invalid_args("find_paths requires a string \"query\"".to_owned());
            };
            let include = match string_vec_field(args, "include") {
                Ok(include) => include,
                Err(detail) => return invalid_args(detail),
            };
            match search::find_paths_inner(Path::new(root), &query, include.as_deref()) {
                Ok(payload) => ok_json(payload),
                Err(error) => err_text(error),
            }
        }
        "search_files" | "project_matches" => {
            let Some(query) = string_field(args, "query").or_else(|| string_field(args, "pattern"))
            else {
                return invalid_args(format!("{} requires a string \"query\"", ticket.tool));
            };
            let include = match string_vec_field(args, "include") {
                Ok(include) => include,
                Err(detail) => return invalid_args(detail),
            };
            let mode = string_field(args, "mode");
            if args.get("mode").is_some_and(|v| !v.is_null()) && mode.is_none() {
                return invalid_args("search mode must be a string".to_owned());
            }
            match search::search_inner(Path::new(root), &query, mode.as_deref(), include.as_deref())
            {
                Ok(payload) => ok_json(payload),
                Err(error) => err_text(error),
            }
        }
        "git_status" => match git::status_inner(Path::new(root)) {
            Ok(summary) => ok_json(summary),
            Err(error) => err_text(error),
        },
        "project_context" => match catalog::project_context_inner(Path::new(root)) {
            Ok(context) => ok_json(context),
            Err(error) => err_text(error),
        },
        "task" => err_text(
            "task subagents run in the chat turn loop, not via ticket execution".to_owned(),
        ),
        "stage_document" => stage_document_dispatch(&handlers, args, ticket, journal),
        "shell" => {
            let Some(command) = string_field(args, "command") else {
                return invalid_args("shell requires a string \"command\"".to_owned());
            };
            dispatch_shell_command(&handlers, &command, decision)
        }
        "run_project_command" => {
            let Some(command) = check_command(args) else {
                return invalid_args(
                    "run_project_command requires a string \"command\" or a string \"program\" with an optional string-array \"args\""
                        .to_owned(),
                );
            };
            dispatch_shell_command(&handlers, &command, decision)
        }
        other => invalid_args(format!("unknown tool: {other}")),
    }
}

/// `stage_document` dispatch: stages through the shared
/// `redchats-code-review` journal (the same one `code_changes`
/// reconciles and reads), keyed by the run account, so staged
/// proposals surface in Changes/Review exactly like direct
/// `code_stage_document` calls. Fencing is the journal's own
/// `resolve` (escapes/absolute-outside are refused, nothing
/// written); the original file is never touched by staging.
///
/// Arguments (TS caller evidence in `bridge/ports/proposals.ts` —
/// `after`, absent/null = deletion — plus the ticket fixtures):
/// `path` (required), `after` (string, or null/absent for a staged
/// deletion), with `content`/`text` accepted as string aliases when
/// `after` is absent/non-string. Output mirrors the direct
/// command's `StageResult` shape ({outcome,id,path,revision})
/// plus a `bytes` convenience field.
fn stage_document_dispatch(
    handlers: &ToolHandlers,
    args: &Value,
    ticket: &TicketRecord,
    journal: Option<&(String, PathBuf)>,
) -> DispatchResult {
    let Some(path) = string_field(args, "path").filter(|p| !p.is_empty()) else {
        return invalid_args("stage_document requires a string \"path\"".to_owned());
    };
    // Resolve staged content: `after` first (null = deletion
    // staging), then `content`/`text` aliases; absent everything
    // stages a deletion (the direct port's documented rule).
    enum Staged {
        Text(String),
        Delete,
    }
    let staged = match args.get("after") {
        Some(Value::Null) => Staged::Delete,
        Some(Value::String(text)) => Staged::Text(text.clone()),
        Some(_) => {
            return invalid_args(
                "stage_document requires a string \"after\" (or \"content\"/\"text\")".to_owned(),
            );
        }
        None => {
            if let Some(text) = string_field(args, "content").or_else(|| string_field(args, "text"))
            {
                Staged::Text(text)
            } else if args.get("content").is_some() || args.get("text").is_some() {
                return invalid_args(
                    "stage_document requires string \"content\"/\"text\" (or \"after\")".to_owned(),
                );
            } else {
                Staged::Delete
            }
        }
    };
    let Some((account, dir)) = journal else {
        return err_text(
            "stage_document journal unavailable: no journal dir configured".to_owned(),
        );
    };
    let root = handlers.root().to_path_buf();
    let mut handle = match JournalHandle::open(dir, account, &root) {
        Ok(handle) => handle,
        Err(error) => return err_text(error.to_string()),
    };
    let after = match staged {
        Staged::Text(text) => Some(text),
        Staged::Delete => None,
    };
    let bytes = after.as_ref().map_or(0, String::len);
    match redchats_code_review::stage_document(&root, &mut handle, &ticket.call_id, &path, after)
    {
        Ok(outcome) => {
            let (outcome_str, id_out, revision) = match &outcome {
                StageOutcome::Created => (
                    "created",
                    Some(ticket.call_id.clone()),
                    handle
                        .edits()
                        .iter()
                        .find(|e| e.id == ticket.call_id)
                        .map(|e| e.revision),
                ),
                StageOutcome::Chained { revision } => {
                    ("chained", Some(ticket.call_id.clone()), Some(*revision))
                }
                StageOutcome::Dropped => ("dropped", None, None),
            };
            DispatchResult {
                ok: true,
                output: Some(json!({
                    "outcome": outcome_str,
                    "id": id_out,
                    "path": path,
                    "revision": revision,
                    "bytes": bytes,
                })),
                error: None,
                outcome: None,
            }
        }
        Err(error) => err_text(error.to_string()),
    }
}


fn u64_field(args: &Value, field: &str) -> Result<Option<u64>, String> {
    match args.get(field) {
        None | Some(Value::Null) => Ok(None),
        Some(value) => value
            .as_u64()
            .map(Some)
            .ok_or_else(|| format!("\"{field}\" must be a non-negative integer")),
    }
}

fn format_grep_matches(matches: &[GrepMatch]) -> String {
    if matches.is_empty() {
        "(no matches)".to_owned()
    } else {
        matches
            .iter()
            .map(|m| format!("{}:{}: {}", m.path.display(), m.line_no, m.line))
            .collect::<Vec<_>>()
            .join("\n")
    }
}

/// Flatten an executed shell result into text: stdout, then stderr,
/// then a non-zero/`None` exit-code marker (turn-loop wording).
pub(super) fn format_executed(stdout: &str, stderr: &str, code: Option<i32>) -> String {
    let mut out = stdout.to_owned();
    for chunk in [stderr, &exit_marker(code)] {
        if chunk.is_empty() {
            continue;
        }
        if !out.is_empty() && !out.ends_with('\n') {
            out.push('\n');
        }
        out.push_str(chunk);
    }
    out
}

fn exit_marker(code: Option<i32>) -> String {
    match code {
        Some(0) => String::new(),
        Some(code) => format!("[exit code: {code}]"),
        None => "[exit code: none (signaled or failed to start)]".to_owned(),
    }
}

/// Truncate to the turn-loop tool-detail cap (chars, ellipsis tail).
pub(super) fn truncate_chars(text: &str) -> String {
    if text.chars().count() <= MAX_TOOL_DETAIL_CHARS {
        return text.to_owned();
    }
    let mut out: String = text.chars().take(MAX_TOOL_DETAIL_CHARS - 1).collect();
    out.push('…');
    out
}
