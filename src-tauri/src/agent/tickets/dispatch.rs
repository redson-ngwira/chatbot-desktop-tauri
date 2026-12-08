//! Tool dispatch for prepared tickets: argument extraction and
//! handler invocation, mirroring `turn_loop::dispatch` semantics
//! (same invalid-args wording, same `wrote … bytes` / `edited …`
//! confirmations, same shell output flattening) but returning
//! `ToolResult`-shaped outcomes instead of chat tool rows.

use std::path::PathBuf;

use serde_json::{Value, json};

use redchats_agent_core::guardian::Guardian;
use redchats_agent_core::session::turn_loop::MAX_TOOL_DETAIL_CHARS;
use redchats_agent_core::tools::handlers::{ShellOutcome, ToolError, ToolHandlers};
use redchats_code_core::policy::ApprovalOutcome;
use redchats_execpolicy_rules::{Decision as ExecDecision, Policy};
use redchats_file_search::GrepMatch;
use redchats_config::AgentConfig;
use redchats_protocol::Decision;

use super::{guardian_default, string_field};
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

pub(super) fn dispatch_prepared(
    ticket: &TicketRecord,
    args: &Value,
    root: &str,
    decision: Option<Decision>,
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
        "shell" => {
            let Some(command) = string_field(args, "command") else {
                return invalid_args("shell requires a string \"command\"".to_owned());
            };
            let approved = matches!(decision, Some(Decision::Once | Decision::Always));
            match run_shell(&handlers, &command, &guardian_default(), approved) {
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
        other => invalid_args(format!("unknown tool: {other}")),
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
