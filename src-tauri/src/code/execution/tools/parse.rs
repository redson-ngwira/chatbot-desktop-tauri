//! Tool catalogue argument types and parsing (`deny_unknown_fields`, RP-M6).

use super::super::super::actuation::AgentPtyRef;
use super::super::super::actuation::browser::{BrowserAction, parse_browser_action};
use super::super::super::extensions::mcp::parse_qualified_name;
use redchats_code_core::policy::ToolKind;
use serde::Deserialize;

/// Host-side bound on one MCP call's canonical argument serialisation
/// (bytes). Mirrors the session layer's 32 KiB tool-argument cap
/// (`TOOL_ARGUMENT_CAP_BYTES`, applied to the raw model arguments in
/// `toolCalls.ts`) so a direct bridge caller cannot bypass it with a
/// passthrough MCP payload.
pub const MCP_ARGUMENTS_CAP_BYTES: usize = 32 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ListFilesArgs {
    #[serde(default)]
    pub path: Option<String>,
}
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PathArgs {
    pub path: String,
}
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct QueryArgs {
    pub query: String,
    #[serde(default)]
    pub include: Option<Vec<String>>,
    #[serde(default)]
    pub mode: Option<String>,
}
#[derive(Debug, Clone, PartialEq, Eq, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EmptyArgs {}
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StageDocumentArgs {
    pub path: String,
    #[serde(default)]
    pub content: Option<String>,
}
/// One MCP passthrough call: `arguments` is the canonical JSON-object
/// serialisation (sorted keys), re-parsed verbatim at dispatch. The
/// server's own schema owns field validation (extensions contract);
/// this host only bounds the payload and qualifies the name.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct McpCallArgs {
    pub server: String,
    pub tool: String,
    pub arguments: String,
}
/// Agent-PTY session selector exactly as the ticket port forwards it
/// (`bridge/ports/actuation.ts`): either the minted `AgentPtyRef`
/// object the `agent_pty_open` result carries, or its bare id string.
/// Dispatch resolves bare ids only to refs this process minted; the
/// agent store re-checks the full (account, project, run,
/// generation) binding on every call either way.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(untagged)]
pub enum AgentPtySessionArg {
    Ref(AgentPtyRef),
    Id(String),
}
/// `browser_action` wrapper: `action` stays a raw value here so the
/// closed-enum strict parse (`parse_browser_action`, no
/// `evaluate`/`run_code`/hosted spelling) owns the verb refusal.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
struct BrowserActionArgs {
    pub action: serde_json::Value,
}
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AgentPtySendArgs {
    pub session: AgentPtySessionArg,
    pub input: String,
}
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AgentPtyReadArgs {
    pub session: AgentPtySessionArg,
    #[serde(default, alias = "maxLines")]
    pub max_lines: Option<usize>,
    #[serde(default, alias = "promptMarker")]
    pub prompt_marker: Option<String>,
}
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AgentPtySessionArgs {
    pub session: AgentPtySessionArg,
}
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RunProjectCommandArgs {
    /// Catalog entry name, or a bare/absolute token resolved under system prefixes only.
    pub program: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub writable: bool,
}

/// Named refusal for direct bridge calls to the session-handled
/// `ask_question` tool (C-47): the session intercepts the call and
/// feeds the answer back as a tool result; the host never executes it.
pub const ASK_QUESTION_SESSION_HANDLED: &str =
    "ask_question is a session-handled tool and is never executed by the host";

/// Validated shape of an `ask_question` call (Check-classified like
/// `run_project_command`, but refused at parse — see the arm below).
/// Option entries stay opaque here: the session-side producer owns
/// their normalisation (`{id,label}` / string tolerance).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
#[allow(dead_code)]
struct AskQuestionArgs {
    pub question: String,
    #[serde(default)] pub options: Vec<serde_json::Value>,
    #[serde(default, alias = "choices")] pub choices: Vec<serde_json::Value>,
    #[serde(default, alias = "multiSelect")] pub multi_select: bool,
    #[serde(default, alias = "timeoutMs")] pub timeout_ms: Option<i64>,
    #[serde(default)] pub blocking: Option<bool>,
    #[serde(default, alias = "allowOther")] pub allow_other: Option<bool>,
}

/// A parsed, validated tool call.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ToolArgs {
    ListFiles(ListFilesArgs),
    ReadFile(PathArgs),
    ReadDocument(PathArgs),
    FindPaths(QueryArgs),
    SearchFiles(QueryArgs),
    ProjectMatches(QueryArgs),
    GitStatus(EmptyArgs),
    ProjectContext(EmptyArgs),
    StageDocument(StageDocumentArgs),
    RunProjectCommand(RunProjectCommandArgs),
    Mcp(McpCallArgs),
    BrowserAction(BrowserAction),
    AgentPtyOpen(EmptyArgs),
    AgentPtySend(AgentPtySendArgs),
    AgentPtyRead(AgentPtyReadArgs),
    AgentPtyInterrupt(AgentPtySessionArgs),
    AgentPtyClose(AgentPtySessionArgs),
}
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedCall {
    pub name: String,
    pub kind: ToolKind,
    pub args: ToolArgs,
}

/// Parse model `arguments` (object or JSON string carrying one) plus its
/// canonical serialisation for the doom-loop guard (RP-G4).
pub fn parse_call(
    name: &str,
    arguments: &serde_json::Value,
) -> Result<(ParsedCall, String), String> {
    let value: serde_json::Value = match arguments {
        serde_json::Value::String(text) => serde_json::from_str(text)
            .map_err(|e| format!("{name} arguments are not valid JSON: {e}"))?,
        other => other.clone(),
    };
    if !value.is_object() {
        return Err(format!("{name} arguments must be a JSON object"));
    }
    let canonical = value.to_string(); // serde_json maps sort keys: canonical
    // Same host bound as MCP passthrough (see MCP_ARGUMENTS_CAP_BYTES).
    if matches!(name, "browser_action" | "agent_pty_send")
        && canonical.len() > MCP_ARGUMENTS_CAP_BYTES
    {
        return Err(format!(
            "{name} arguments exceed the 32 KiB limit and were refused."
        ));
    }
    let bad = |e: serde_json::Error| format!("{name} arguments invalid: {e}");
    let from = |kind: ToolKind, args: ToolArgs| {
        Ok((
            ParsedCall {
                name: name.to_owned(),
                kind,
                args,
            },
            canonical.clone(),
        ))
    };
    match name {
        "list_files" => from(
            ToolKind::Read,
            ToolArgs::ListFiles(serde_json::from_value(value).map_err(bad)?),
        ),
        "read_file" => from(
            ToolKind::Read,
            ToolArgs::ReadFile(serde_json::from_value(value).map_err(bad)?),
        ),
        "read_document" => from(
            ToolKind::Read,
            ToolArgs::ReadDocument(serde_json::from_value(value).map_err(bad)?),
        ),
        "find_paths" => from(
            ToolKind::Read,
            ToolArgs::FindPaths(serde_json::from_value(value).map_err(bad)?),
        ),
        "search_files" => from(
            ToolKind::Read,
            ToolArgs::SearchFiles(serde_json::from_value(value).map_err(bad)?),
        ),
        "project_matches" => from(
            ToolKind::Read,
            ToolArgs::ProjectMatches(serde_json::from_value(value).map_err(bad)?),
        ),
        "git_status" => from(
            ToolKind::Read,
            ToolArgs::GitStatus(serde_json::from_value(value).map_err(bad)?),
        ),
        "project_context" => from(
            ToolKind::Read,
            ToolArgs::ProjectContext(serde_json::from_value(value).map_err(bad)?),
        ),
        "stage_document" => from(
            ToolKind::Edit,
            ToolArgs::StageDocument(serde_json::from_value(value).map_err(bad)?),
        ),
        "run_project_command" => from(
            ToolKind::Check,
            ToolArgs::RunProjectCommand(serde_json::from_value(value).map_err(bad)?),
        ),
        // ask_question is Check-classified, but session-handled: the
        // shape is validated, then refused NAMED here so no ticket is
        // ever minted and the host never executes it. (A ParsedCall
        // variant would need an exhaustive-match arm in dispatch.rs,
        // outside this seam; refusing at parse is the bridge-visible
        // equivalent — prepare_at propagates this error verbatim.)
        "ask_question" => {
            let args: AskQuestionArgs = serde_json::from_value(value).map_err(bad)?;
            if args.question.trim().is_empty() {
                return Err(format!("{name} arguments invalid: question is required"));
            }
            if args.options.is_empty() && args.choices.is_empty() {
                return Err(format!("{name} arguments invalid: at least one option is required"));
            }
            Err(ASK_QUESTION_SESSION_HANDLED.to_owned())
        }
        // Actuation (F20/B-U3 ticket path): Check-kind like MCP
        // (`mcp_requirement` matrix) — ticketed, never automatic.
        // `browser_action` parse enforces only the closed enum; the
        // BrowserGate refusal seam stays in dispatch (no bypass here).
        "browser_action" => {
            let args: BrowserActionArgs = serde_json::from_value(value).map_err(bad)?;
            let action = parse_browser_action(&args.action)
                .map_err(|e| format!("{name} arguments invalid: {e}"))?;
            from(ToolKind::Check, ToolArgs::BrowserAction(action))
        }
        "agent_pty_open" => from(
            ToolKind::Check,
            ToolArgs::AgentPtyOpen(serde_json::from_value(value).map_err(bad)?),
        ),
        "agent_pty_send" => from(
            ToolKind::Check,
            ToolArgs::AgentPtySend(serde_json::from_value(value).map_err(bad)?),
        ),
        "agent_pty_read" => from(
            ToolKind::Check,
            ToolArgs::AgentPtyRead(serde_json::from_value(value).map_err(bad)?),
        ),
        "agent_pty_interrupt" => from(
            ToolKind::Check,
            ToolArgs::AgentPtyInterrupt(serde_json::from_value(value).map_err(bad)?),
        ),
        "agent_pty_close" => from(
            ToolKind::Check,
            ToolArgs::AgentPtyClose(serde_json::from_value(value).map_err(bad)?),
        ),
        other => {
            // MCP server-qualified names (`mcp__<server>__<tool>`): the
            // extensions parser owns the grammar (reused, not duplicated).
            // Check-kind per the code-core matrix (`mcp_requirement`):
            // ticketed like `run_project_command`, never automatic.
            if other.starts_with("mcp__") {
                match parse_qualified_name(other) {
                    Some((server, tool)) => {
                        if canonical.len() > MCP_ARGUMENTS_CAP_BYTES {
                            return Err(format!(
                                "{other} arguments exceed the 32 KiB limit and were refused."
                            ));
                        }
                        from(
                            ToolKind::Check,
                            ToolArgs::Mcp(McpCallArgs {
                                server,
                                tool,
                                arguments: canonical.clone(),
                            }),
                        )
                    }
                    None => Err(format!(
                        "malformed mcp tool name {other:?} (expected mcp__<server>__<tool>)"
                    )),
                }
            } else {
                Err(format!("unknown tool {other:?}"))
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn session_ref() -> serde_json::Value {
        json!({"id": "agentpty-1-0123456789abcdef", "generation": 1,
               "account": "acct", "project": "/tmp/p", "run": "run-1",
               "cols": 120, "rows": 40})
    }

    #[test]
    fn parse_accepts_browser_action_as_check() {
        let (parsed, _) =
            parse_call("browser_action", &json!({"action": {"kind": "snapshot"}})).unwrap();
        assert_eq!(parsed.kind, ToolKind::Check, "browser rides Check matrix");
        assert!(matches!(
            parsed.args,
            ToolArgs::BrowserAction(BrowserAction::Snapshot)
        ));
        let navigated = parse_call(
            "browser_action",
            &json!({"action": {"kind": "navigate", "url": "http://localhost:5173/"}}),
        )
        .unwrap();
        assert!(matches!(
            navigated.0.args,
            ToolArgs::BrowserAction(BrowserAction::Navigate { .. })
        ));
        // JSON-string arguments take the same path (port ticket shape).
        let via_string =
            parse_call("browser_action", &json!("{\"action\":{\"kind\":\"tabs\"}}")).unwrap();
        assert_eq!(via_string.0.kind, ToolKind::Check);
    }

    #[test]
    fn parse_accepts_all_agent_pty_names_as_check() {
        for (name, args) in [
            ("agent_pty_open", json!({})),
            (
                "agent_pty_send",
                json!({"session": session_ref(), "input": "echo hi"}),
            ),
            (
                "agent_pty_send",
                json!({"session": "agentpty-1-x", "input": "echo hi"}),
            ),
            ("agent_pty_read", json!({"session": "s", "max_lines": 4})),
            ("agent_pty_read", json!({"session": session_ref()})),
            ("agent_pty_interrupt", json!({"session": session_ref()})),
            ("agent_pty_close", json!({"session": "s"})),
        ] {
            let (parsed, _) = parse_call(name, &args).unwrap();
            assert_eq!(parsed.kind, ToolKind::Check, "{name}");
            assert_eq!(parsed.name, name);
        }
        let (sent, _) = parse_call(
            "agent_pty_send",
            &json!({"session": "s1", "input": "echo hi"}),
        )
        .unwrap();
        match sent.args {
            ToolArgs::AgentPtySend(a) => {
                assert_eq!(a.session, AgentPtySessionArg::Id("s1".into()));
                assert_eq!(a.input, "echo hi");
            }
            other => panic!("expected AgentPtySend, got {other:?}"),
        }
    }

    #[test]
    fn parse_refuses_ask_question_as_session_handled() {
        // Valid shape (Check-classified catalogue entry): direct bridge
        // calls refuse NAMED — no ticket, host never executes it.
        let err = parse_call(
            "ask_question",
            &json!({"question": "Ship it?", "options": [{"id": "yes", "label": "Yes"}, "No"],
                    "multiSelect": false, "timeoutMs": 60000}),
        )
        .unwrap_err();
        assert!(err.contains("session-handled tool"), "{err}");
        assert_eq!(err, ASK_QUESTION_SESSION_HANDLED);
        // `choices` alias takes the same path; malformed shapes refuse as invalid.
        let err = parse_call("ask_question", &json!({"question": "Pick?", "choices": ["a"]})).unwrap_err();
        assert!(err.contains("session-handled tool"), "{err}");
        for args in [
            json!({"options": ["a"]}),
            json!({"question": " ", "options": ["a"]}),
            json!({"question": "Q?", "options": []}),
            json!({"question": "Q?", "options": ["a"], "evil": 1}),
        ] {
            assert!(parse_call("ask_question", &args).is_err(), "{args}");
        }
        // Catalogue advertises the (session-handled) name.
        assert!(super::super::TOOL_NAMES.contains(&"ask_question"));
    }

    #[test]
    fn parse_rejects_malformed_actuation_calls() {
        // Closed enum: evaluate/run_code/hosted never parse as actions.
        for bad_kind in ["evaluate", "run_code", "hosted"] {
            let err = parse_call(
                "browser_action",
                &json!({"action": {"kind": bad_kind, "code": "alert(1)"}}),
            )
            .unwrap_err();
            assert!(err.contains("closed enum"), "{bad_kind}: {err}");
        }
        for (name, args) in [
            ("browser_action", json!({})),
            ("browser_action", json!({"action": {"kind": "navigate"}})),
            (
                "browser_action",
                json!({"action": {"kind": "snapshot"}, "evil": 1}),
            ),
            ("browser_action", json!({"action": {"target": "#x"}})),
            ("agent_pty_open", json!({"session": "x"})),
            ("agent_pty_send", json!({"session": "x"})),
            ("agent_pty_send", json!({"input": "hi"})),
            (
                "agent_pty_send",
                json!({"session": "x", "input": "hi", "evil": 1}),
            ),
            ("agent_pty_read", json!({"session": 123})),
            ("agent_pty_interrupt", json!({})),
            ("agent_pty_close", json!({"session": "x", "input": "hi"})),
            ("terminal_write", json!({"session": "x", "input": "hi"})),
        ] {
            assert!(parse_call(name, &args).is_err(), "{name} {args}");
        }
        let err = parse_call(
            "agent_pty_send",
            &json!({"session": "x", "input": "y".repeat(33_000)}),
        )
        .unwrap_err();
        assert!(err.contains("32 KiB"), "host cap mirrors MCP: {err}");
    }
}
