//! Tool-call dispatch for [`super::run_turn`]: registry validation,
//! argument extraction, handler invocation, and the guardian/policy
//! gates for shell calls.

use redchats_execpolicy_rules::Policy;
use redchats_tools::ToolRegistry;
use serde_json::Value;

use crate::client::{ModelClientFactory, ToolCallReq};
use crate::guardian::{Guardian, GuardianDecision};
use crate::session::turn_loop::{BeforeEditHook, TurnCancel, TurnEvent};
use crate::session::{SessionService, TurnContext};
use crate::tools::handlers::{ShellOutcome, ToolError, ToolHandlers};

mod task;

pub(super) use task::{dispatch_task, format_executed};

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
) -> DispatchOutcome {
    if let Err(source) = registry.validate_args(&call.name, &call.args_json) {
        return DispatchOutcome::Error(source.to_string());
    }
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
    let invalid =
        |detail: String| DispatchOutcome::Error(ToolError::InvalidArgs { detail }.to_string());
    if let Some(outcome) = dispatch_code_alias(&call.name, &args, handlers, guardian, policy) {
        return outcome;
    }
    match call.name.as_str() {
        "task" => dispatch_task(
            &args, service, ctx, handlers, guardian, policy, factory, depth, events, cancel,
            before_edit,
        ),
        "read_file" => dispatch_read_file(&args, handlers),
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
            match handlers.write_file(&path, &content) {
                Ok(()) => DispatchOutcome::Done(format!("wrote {path} ({bytes} bytes)")),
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
            match handlers.edit_file(&path, &find, &replace) {
                Ok(()) => DispatchOutcome::Done(format!("edited {path}")),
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
/// `read_document`→read_file handler, `list_files`→glob-all,
/// `find_paths`→glob, `search_files`/`project_matches`→grep,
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
) -> Option<DispatchOutcome> {
    let invalid =
        |detail: String| DispatchOutcome::Error(ToolError::InvalidArgs { detail }.to_string());
    let outcome = match name {
        "read_document" => dispatch_read_file(args, handlers),
        "list_files" => {
            let pattern = string_field(args, "path").unwrap_or_default();
            glob_by_pattern(&pattern, handlers)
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
            grep_by_pattern(&pattern, handlers)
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

fn dispatch_read_file(args: &Value, handlers: &ToolHandlers) -> DispatchOutcome {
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
    match handlers.read_file(&path, start, end) {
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
        } => DispatchOutcome::Done(format_executed(&stdout, &stderr, code)),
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

/// Flatten an executed shell result into tool output text: stdout,
/// then stderr, then a non-zero/`None` exit-code marker.
#[cfg(test)]
mod tests {
    use super::*;
    use crate::tools::handlers::temp_root;
    use redchats_config::AgentConfig;
    use redchats_sandboxing::detect_backend;
    use redchats_tools::builtin_specs;

    fn registry() -> ToolRegistry {
        let mut registry = ToolRegistry::new();
        for spec in builtin_specs() {
            let _ = registry.register(spec);
        }
        registry
    }

    #[test]
    fn code_catalogue_aliases_dispatch_and_host_tools_refuse() {
        let root = temp_root("dispatch-aliases");
        std::fs::write(root.join("hello.txt"), "needle here\n").expect("fixture");
        let handlers = ToolHandlers::new(root.clone()).expect("handlers");
        let guardian = Guardian::from_config(&AgentConfig::default());
        let policy = guardian.policy.clone();
        let registry = registry();
        let call = |name: &str, args_json: &str| ToolCallReq {
            name: name.to_owned(),
            args_json: args_json.to_owned(),
        };
        let mut service = SessionService::new();
        let session = service.create("t", "now", None);
        let ctx = service.begin_turn(&session.id, "m", redchats_config::ApprovalMode::default(), root.clone());
        let mut run = |c: &ToolCallReq| {
            dispatch_tool(
                c, &handlers, &guardian, &policy, &registry, &mut service, &ctx, None, 0,
                &mut Vec::new(), &TurnCancel::default(), None,
            )
        };

        // read_document rides the read_file handler.
        match run(&call("read_document", r#"{"path":"hello.txt"}"#)) {
            DispatchOutcome::Done(text) => assert!(text.contains("needle here"), "{text}"),
            _ => panic!("read_document alias must succeed"),
        }
        // list_files is glob-all; find_paths/search aliases hit
        // the same glob/grep handlers.
        match run(&call("list_files", "{}")) {
            DispatchOutcome::Done(text) => assert!(text.contains("hello.txt"), "{text}"),
            _ => panic!("list_files alias must succeed"),
        }
        match run(&call("find_paths", r#"{"query":"hello"}"#)) {
            DispatchOutcome::Done(text) => assert!(text.contains("hello.txt"), "{text}"),
            _ => panic!("find_paths alias must succeed"),
        }
        match run(&call("search_files", r#"{"query":"needle"}"#)) {
            DispatchOutcome::Done(text) => assert!(text.contains("hello.txt"), "{text}"),
            _ => panic!("search_files alias must succeed"),
        }
        match run(&call("project_matches", r#"{"query":"needle"}"#)) {
            DispatchOutcome::Done(text) => assert!(text.contains("hello.txt"), "{text}"),
            _ => panic!("project_matches alias must succeed"),
        }
        // Host-only tools refuse honestly in the engine loop.
        for name in ["git_status", "project_context", "stage_document"] {
            match run(&call(name, "{}")) {
                DispatchOutcome::Error(detail) => {
                    assert_eq!(detail, format!("tool requires host: {name}"));
                }
                _ => panic!("{name} must require host"),
            }
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn sandboxed_shell_echo_is_done_or_error_never_direct_fallback() {
        // Handlers built the way a host honoring
        // `AgentConfig::sandbox` builds them. With bwrap present the
        // sandboxed echo runs (Done); without it the dispatch must
        // be an Error carrying the sandbox reason — which `run_turn`
        // records as an `"error"` tool message — and the command
        // must not have run directly on the host.
        let root = temp_root("dispatch-sandbox-echo");
        let handlers = ToolHandlers::sandboxed_from_config(
            root.clone(),
            &AgentConfig {
                sandbox: true,
                ..AgentConfig::default()
            },
            &[],
        );
        let guardian = Guardian::from_config(&AgentConfig {
            allowlist: vec!["echo".to_owned()],
            ..AgentConfig::default()
        });
        let policy = guardian.policy.clone();
        let outcome = dispatch_shell("echo hello-turn", &handlers, &guardian, &policy);
        if detect_backend().available {
            match outcome {
                DispatchOutcome::Done(text) => assert_eq!(text, "hello-turn\n"),
                _ => panic!("expected Done for sandboxed echo"),
            }
        } else {
            match outcome {
                DispatchOutcome::Error(reason) => {
                    assert!(reason.contains("bwrap"), "{reason}");
                }
                _ => panic!("expected Error/SandboxUnavailable dispatch"),
            }
        }
        let _ = std::fs::remove_dir_all(&root);
    }
}
