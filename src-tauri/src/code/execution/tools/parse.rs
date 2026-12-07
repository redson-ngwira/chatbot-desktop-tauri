//! Tool catalogue argument types and parsing (`deny_unknown_fields`, RP-M6).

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
