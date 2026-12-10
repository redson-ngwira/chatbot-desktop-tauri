//! Tool-call dispatch for [`super::run_turn`]: registry validation,
//! argument extraction, handler invocation, and the guardian/policy
//! gates for shell calls.

use redchats_execpolicy_rules::Policy;
use redchats_protocol::Message;
use redchats_tools::ToolRegistry;
use serde_json::Value;

use crate::client::{ModelClientFactory, ToolCallReq};
use crate::guardian::{Guardian, GuardianDecision};
use crate::session::turn_loop::{BeforeEditHook, TurnCancel, TurnEvent};
use crate::session::{SessionService, TurnContext};
use crate::tools::handlers::{ShellOutcome, ToolError, ToolHandlers};
use crate::tools::handlers::fs::AppliedTextEdit;

pub(super) mod mode_policy;
mod search;
mod server;
mod task;

pub(super) use task::{TaskRuntime, dispatch_task, dispatch_task_pair, format_executed};

/// What one dispatched tool call produced.
pub(crate) enum DispatchOutcome {
    /// Executed; carries the output text for the tool message.
    Done(String),
    /// Failed (validation, arguments, handler error); the turn
    /// continues with this as an `"error"` tool message.
    Error(String),
    /// Shell command the policy forbids; reported as an error.
    Forbidden { reason: String },
    /// Shell command awaiting approval; ends the turn.
    NeedsApproval { command: String, reason: String },
}

/// Validate `call` against the built-in registry and dispatch it to
/// the handlers by name. Shell calls pass the guardian gate first,
/// then the policy gate inside the shell handler.
#[allow(clippy::too_many_arguments)]
pub(crate) fn dispatch_tool(
    call: &ToolCallReq,
    handlers: &ToolHandlers,
    guardian: &Guardian,
    policy: &Policy,
    registry: &ToolRegistry,
    service: &mut SessionService,
    ctx: &TurnContext,
    factory: Option<&ModelClientFactory>,
    depth: u8,
    events: &mut Vec<TurnEvent>,
    cancel: &TurnCancel,
    before_edit: Option<&BeforeEditHook>,
    applied_edit: &mut Option<AppliedTextEdit>,
) -> DispatchOutcome {
    let args: Value = match serde_json::from_str(&call.args_json) {
        Ok(args) => args,
        Err(source) => {
            return DispatchOutcome::Error(
                ToolError::InvalidArgs {
                    detail: format!("invalid JSON arguments: {source}"),
                }
                .to_string(),
            );
        }
    };
    // Server-owned (`/api/agent/turn`) names/argument spellings
    // translate to the host catalogue here, before registry
    // validation, so server-only names (`run_command`, …) are not
    // rejected as unknown and server-only fields never reach host
    // handlers. The stored transcript keeps the original
    // name/args (see `turn_loop::tool_message`); translation is
    // dispatch-local. Host/env-provider spellings pass through.
    let (name, args) = match server::translate_server_call(&call.name, &args) {
        server::Translation::Host(name, args) => (name, args),
        server::Translation::Error(detail) => return DispatchOutcome::Error(detail),
    };
    if let Some(reason) = mode_policy::refusal(ctx.mode, &name) {
        return DispatchOutcome::Error(reason);
    }
    if let Err(source) = registry.validate_args(&name, &args.to_string()) {
        return DispatchOutcome::Error(source.to_string());
    }
    let invalid =
        |detail: String| DispatchOutcome::Error(ToolError::InvalidArgs { detail }.to_string());
    if let Some(outcome) = dispatch_code_alias(&name, &args, handlers, guardian, policy, cancel) {
        return outcome;
    }
    match name.as_str() {
        "task" => dispatch_task(
            &args,
            service,
            ctx,
            handlers,
            guardian,
            policy,
            factory,
            depth,
            events,
            cancel,
        ),
        "read_file" => dispatch_read_file(&args, handlers, cancel),
        "create_directory" => {
            let Some(path) = string_field(&args, "path") else {
                return invalid("create_directory requires a string \"path\"".to_owned());
            };
            match handlers.create_directory(&path) {
                Ok(()) => DispatchOutcome::Done(format!("created directory {path}")),
                Err(error) => DispatchOutcome::Error(error.to_string()),
            }
        }
        "write_file" => {
            let (Some(path), Some(content)) =
                (string_field(&args, "path"), string_field(&args, "content"))
            else {
                return invalid("write_file requires string \"path\" and \"content\"".to_owned());
            };
            if let Some(detail) = before_edit_hook(before_edit, &path) {
                return invalid(detail);
            }
            let bytes = content.len();
            match handlers.write_file_recorded(&path, content) {
                Ok(edit) => {
                    *applied_edit = edit;
                    DispatchOutcome::Done(format!("wrote {path} ({bytes} bytes)"))
                }
                Err(source) => DispatchOutcome::Error(source.to_string()),
            }
        }
        "edit_file" => {
            let (Some(path), Some(find), Some(replace)) = (
                string_field(&args, "path"),
                string_field(&args, "find"),
                string_field(&args, "replace"),
            ) else {
                return invalid(
                    "edit_file requires string \"path\", \"find\", and \"replace\"".to_owned(),
                );
            };
            if let Some(detail) = before_edit_hook(before_edit, &path) {
                return invalid(detail);
            }
            match handlers.edit_file_recorded(&path, &find, &replace) {
                Ok(edit) => {
                    *applied_edit = edit;
                    DispatchOutcome::Done(format!("edited {path}"))
                }
                Err(source) => DispatchOutcome::Error(source.to_string()),
            }
        }
        "grep" => {
            let Some(pattern) =
                string_field(&args, "pattern").or_else(|| string_field(&args, "query"))
            else {
                return invalid("grep requires a string \"pattern\"".to_owned());
            };
            grep_by_pattern(&pattern, handlers)
        }
        "glob" => {
            let Some(pattern) =
                string_field(&args, "pattern").or_else(|| string_field(&args, "path"))
            else {
                return invalid("glob requires a string \"pattern\"".to_owned());
            };
            glob_by_pattern(&pattern, handlers)
        }
        "shell" => {
            let Some(command) = string_field(&args, "command") else {
                return invalid("shell requires a string \"command\"".to_owned());
            };
            dispatch_shell(&command, handlers, guardian, policy)
        }
        other => DispatchOutcome::Error(
            ToolError::InvalidArgs {
                detail: format!("unknown tool: {other}"),
            }
            .to_string(),
        ),
    }
}

/// TS Code-catalogue aliases for the engine-only loop:
/// `read_document`→read_file handler, `list_files`→folder listing,
/// `find_paths`→glob, `search_files`/`project_matches`→scoped grep,
/// `run_project_command`→shell. Host-only tools
/// (`git_status`/`project_context`/`stage_document`) have no
/// handler here and refuse with `tool requires host: <name>`.
/// `None` for the original six tool names.
fn dispatch_code_alias(
    name: &str,
    args: &Value,
    handlers: &ToolHandlers,
    guardian: &Guardian,
    policy: &Policy,
    cancel: &TurnCancel,
) -> Option<DispatchOutcome> {
    let invalid =
        |detail: String| DispatchOutcome::Error(ToolError::InvalidArgs { detail }.to_string());
    let outcome = match name {
        "read_document" => dispatch_read_file(args, handlers, cancel),
        "list_files" => {
            let scope = match optional_directory(args) {
                Ok(scope) => scope,
                Err(detail) => return Some(invalid(detail)),
            };
            match handlers.list_directory(scope, crate::tools::handlers::fs::MAX_GLOB_RESULTS) {
                Ok(listing) => {
                    let mut entries: Vec<String> = listing.entries.iter().map(|entry| {
                        let path = entry.path.to_string_lossy().replace('\\', "/");
                        if entry.directory { format!("{path}/") } else { path }
                    }).collect();
                    if listing.truncated {
                        entries.push("(listing capped; open a specific folder to narrow it)".to_owned());
                    }
                    if entries.is_empty() {
                        entries.push("(empty folder)".to_owned());
                    }
                    DispatchOutcome::Done(entries.join("\n"))
                }
                Err(error) => DispatchOutcome::Error(error.to_string()),
            }
        }
        "find_paths" => {
            let Some(query) = string_field(args, "query").or_else(|| string_field(args, "pattern"))
            else {
                return Some(invalid("find_paths requires a string \"query\"".to_owned()));
            };
            glob_by_pattern(&query, handlers)
        }
        "search_files" | "project_matches" => {
            let Some(pattern) =
                string_field(args, "query").or_else(|| string_field(args, "pattern"))
            else {
                return Some(invalid(format!("{name} requires a string \"query\"")));
            };
            let scope = match optional_directory(args) {
                Ok(scope) => scope,
                Err(detail) => return Some(invalid(detail)),
            };
            search::dispatch(handlers, &pattern, scope, args, cancel)
        }
        "run_project_command" => {
            let Some(command) = command_from_args(args) else {
                return Some(invalid(
                    "run_project_command requires a string \"command\" or a string \"program\" with an optional string-array \"args\""
                        .to_owned(),
                ));
            };
            dispatch_shell(&command, handlers, guardian, policy)
        }
        "git_status" | "project_context" | "stage_document" => {
            DispatchOutcome::Error(format!("tool requires host: {name}"))
        }
        _ => return None,
    };
    Some(outcome)
}

fn optional_directory(args: &Value) -> Result<Option<&str>, String> {
    match args.get("path") {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(path)) => Ok(Some(path.as_str())),
        Some(_) => Err("\"path\" must be a string naming a workspace folder".to_owned()),
    }
}

fn grep_by_pattern(pattern: &str, handlers: &ToolHandlers) -> DispatchOutcome {
    match handlers.grep_tool(pattern) {
        Ok(matches) => DispatchOutcome::Done(format_grep_matches(&matches)),
        Err(source) => DispatchOutcome::Error(source.to_string()),
    }
}

fn glob_by_pattern(pattern: &str, handlers: &ToolHandlers) -> DispatchOutcome {
    match handlers.glob_tool(pattern) {
        Ok(paths) => DispatchOutcome::Done(
            paths
                .iter()
                .map(|path| path.display().to_string())
                .collect::<Vec<_>>()
                .join("\n"),
        ),
        Err(source) => DispatchOutcome::Error(source.to_string()),
    }
}

/// Command string for `run_project_command`: `{command}`, or
/// `{program, args}` (string array) joined with spaces. `None`
/// when neither spelling yields a command (a wrong-typed `args`
/// is refused rather than approximated).
fn command_from_args(args: &Value) -> Option<String> {
    if let Some(command) = string_field(args, "command") {
        return Some(command);
    }
    let program = string_field(args, "program").filter(|p| !p.is_empty())?;
    let mut command = program;
    match args.get("args") {
        None | Some(Value::Null) => {}
        Some(Value::Array(items)) => {
            for item in items {
                command.push(' ');
                command.push_str(item.as_str()?);
            }
        }
        Some(_) => return None,
    }
    Some(command)
}

fn dispatch_read_file(args: &Value, handlers: &ToolHandlers, cancel: &TurnCancel) -> DispatchOutcome {
    let invalid =
        |detail: String| DispatchOutcome::Error(ToolError::InvalidArgs { detail }.to_string());
    let Some(path) = string_field(args, "path") else {
        return invalid("read_file requires a string \"path\"".to_owned());
    };
    let start = match u64_field(args, "start") {
        Ok(start) => start,
        Err(detail) => return invalid(detail),
    };
    let end = match u64_field(args, "end") {
        Ok(end) => end,
        Err(detail) => return invalid(detail),
    };
    match handlers.read_source_page(&path, start, end, cancel.flag()) {
        Ok(content) => DispatchOutcome::Done(content),
        Err(source) => DispatchOutcome::Error(source.to_string()),
    }
}

/// Guardian gate, then the policy-gated shell handler.
fn dispatch_shell(
    command: &str,
    handlers: &ToolHandlers,
    guardian: &Guardian,
    policy: &Policy,
) -> DispatchOutcome {
    match guardian.decide(command) {
        GuardianDecision::Allow => {}
        GuardianDecision::NeedsApproval => {
            return DispatchOutcome::NeedsApproval {
                command: command.to_owned(),
                reason: "guardian requires approval for this command; not executed".to_owned(),
            };
        }
        GuardianDecision::Forbidden => {
            return DispatchOutcome::Forbidden {
                reason: "guardian forbids this command".to_owned(),
            };
        }
    }
    match handlers.shell_tool(command, policy, |words: &[String]| {
        guardian.classifier_decision(words)
    }) {
        ShellOutcome::Executed {
            stdout,
            stderr,
            code,
        } => {
            let output = format_executed(&stdout, &stderr, code);
            if code == Some(0) {
                DispatchOutcome::Done(output)
            } else {
                DispatchOutcome::Error(output)
            }
        }
        ShellOutcome::NeedsApproval { command, reason } => {
            DispatchOutcome::NeedsApproval { command, reason }
        }
        ShellOutcome::Forbidden { command: _, reason } => DispatchOutcome::Forbidden { reason },
        // Fail-closed sandbox path: nothing ran. Report it like any
        // other handler failure — an "error" tool message carrying
        // the reason — and let the turn continue. Never retry the
        // command directly on the host.
        ShellOutcome::SandboxUnavailable { reason } => DispatchOutcome::Error(reason),
    }
}

/// Run the host pre-edit hook (checkpoint snapshot) before a write.
/// `Some(detail)` refuses the edit; `None` means the hook accepted
/// it (or none was configured). The hook receives the project-
/// relative path exactly as the model supplied it.
fn before_edit_hook(before_edit: Option<&BeforeEditHook>, path: &str) -> Option<String> {
    before_edit.and_then(|hook| hook(path).err())
}

pub(crate) fn string_field(args: &Value, field: &str) -> Option<String> {
    args.get(field).and_then(Value::as_str).map(str::to_owned)
}

/// Optional numeric field: absent/`null` is `None`; a non-negative
/// JSON number is `Some`; anything else is an error detail.
fn u64_field(args: &Value, field: &str) -> Result<Option<u64>, String> {
    match args.get(field) {
        None | Some(Value::Null) => Ok(None),
        Some(value) => value
            .as_u64()
            .map(Some)
            .ok_or_else(|| format!("\"{field}\" must be a non-negative integer")),
    }
}

fn format_grep_matches(matches: &[redchats_file_search::GrepMatch]) -> String {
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

#[cfg(test)]
mod tests;

/// Build the protocol tool message for `call`: display verb from the
/// tool name, target from its arguments (best-effort), `stat` and
/// pre-truncated `detail` from the outcome. The originating call
/// identity (`call_id`, original `name`, verbatim `args_json`) is
/// stored alongside so a later gateway round can rebuild the
/// server transcript exactly — host dispatch translations never
/// rewrite these stored originals.
pub(super) fn tool_message(
    id: &str,
    call_id: &str,
    call: &ToolCallReq,
    stat: &str,
    detail: String,
) -> Message {
    Message::Tool {
        id: id.to_owned(),
        verb: verb_for(&call.name).to_owned(),
        target: target_for(call),
        stat: Some(stat.to_owned()),
        detail: Some(detail),
        diff: None,
        files: None,
        call_id: Some(call_id.to_owned()),
        name: Some(call.name.clone()),
        args_json: Some(call.args_json.clone()),
    }
}

fn verb_for(name: &str) -> &str {
    match name {
        "read_file" => "Read",
        "write_file" => "Wrote",
        "edit_file" => "Edited",
        "grep" | "search_files" => "Searched",
        "glob" | "list_files" => "Listed",
        "shell" | "run_command" | "run_project_command" | "run_project_check" => "Ran",
        "create_directory" => "Created",
        "task" => "Delegated",
        super::INSPECT_PREVIEW => "Inspected",
        super::INTERACT_WITH_PREVIEW => "Operated",
        super::START_DEV_SERVER => "Started",
        other => other,
    }
}

/// Best-effort display target: the call's path/command/pattern
/// argument, or the tool name when none is recoverable.
fn target_for(call: &ToolCallReq) -> String {
    if call.name == super::START_DEV_SERVER {
        return "development server".to_owned();
    }
    if matches!(call.name.as_str(), super::INSPECT_PREVIEW | super::INTERACT_WITH_PREVIEW) {
        return "browser preview".to_owned();
    }
    let Ok(args) = serde_json::from_str::<Value>(&call.args_json) else {
        return call.name.clone();
    };
    for field in ["path", "program", "command", "pattern", "query", "description"] {
        if let Some(value) = string_field(&args, field) {
            return value;
        }
    }
    call.name.clone()
}
