//! Tool catalogue argument types and parsing (`deny_unknown_fields`, RP-M6).

use redchats_code_core::policy::ToolKind;
use serde::Deserialize;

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
        other => Err(format!("unknown tool {other:?}")),
    }
}
