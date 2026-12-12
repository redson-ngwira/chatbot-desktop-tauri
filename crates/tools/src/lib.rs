//! Tool schemas, catalog messages and dynamic tool plumbing.
//!
//! [`ToolRegistry`] is a name-keyed registry of [`ToolSpec`]s.
//! Registration rejects duplicate (and empty) names; listing is
//! sorted by name. [`ToolRegistry::validate_args`] checks only that
//! the named tool exists and that its arguments parse as a JSON
//! **object** — deeper schema-shape validation (required fields,
//! value types, `additionalProperties`) against the spec's
//! `input_schema_json` is intentionally out of scope here and is a
//! later layer (see the `json_schema` module seam).
//!
//! [`builtin_specs`] returns the specs for the agent's core tools.

pub mod catalog;
pub mod json_schema;

pub use catalog::catalog_text;

use std::collections::BTreeMap;

/// Specification of one tool callable by the agent.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct ToolSpec {
    /// Unique tool name, e.g. `read_file`.
    pub name: String,
    /// One-line human/model-readable description.
    pub description: String,
    /// JSON Schema (as text) describing the tool's input object.
    pub input_schema_json: String,
}

/// Errors returned by [`ToolRegistry`] operations.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum ToolError {
    /// A tool with this name is already registered.
    #[error("duplicate tool name: {name}")]
    DuplicateTool {
        /// The conflicting tool name.
        name: String,
    },
    /// A tool was registered with an empty name.
    #[error("tool name must not be empty")]
    EmptyName,
    /// No tool is registered under this name.
    #[error("unknown tool: {name}")]
    UnknownTool {
        /// The name that was looked up.
        name: String,
    },
    /// The arguments are not valid JSON.
    #[error("invalid JSON arguments for tool {name}: {detail}")]
    InvalidJson {
        /// Tool the arguments were validated for.
        name: String,
        /// The JSON parser's error message.
        detail: String,
    },
    /// The arguments parse as JSON but are not a JSON object.
    #[error("arguments for tool {name} must be a JSON object")]
    ArgsNotObject {
        /// Tool the arguments were validated for.
        name: String,
    },
}

/// A registry of tool specs, keyed by name (kept sorted).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ToolRegistry {
    specs: BTreeMap<String, ToolSpec>,
}

impl ToolRegistry {
    /// An empty registry.
    pub fn new() -> Self {
        Self::default()
    }

    /// Register `spec`. Fails if `spec.name` is empty or a tool with
    /// the same name is already registered.
    pub fn register(&mut self, spec: ToolSpec) -> Result<(), ToolError> {
        if spec.name.trim().is_empty() {
            return Err(ToolError::EmptyName);
        }
        if self.specs.contains_key(&spec.name) {
            return Err(ToolError::DuplicateTool { name: spec.name });
        }
        self.specs.insert(spec.name.clone(), spec);
        Ok(())
    }

    /// The spec registered under `name`, if any.
    pub fn get(&self, name: &str) -> Option<&ToolSpec> {
        self.specs.get(name)
    }

    /// All registered specs, sorted by name.
    pub fn list(&self) -> Vec<ToolSpec> {
        self.specs.values().cloned().collect()
    }

    /// Validate `args_json` for tool `name`: the tool must exist and
    /// the arguments must parse as a JSON object.
    ///
    /// This is an object-check only. It does **not** validate the
    /// arguments against the tool's `input_schema_json` (required
    /// fields, types, etc.) and does not validate the schema text
    /// itself; that deeper validation is out of scope for this crate.
    pub fn validate_args(&self, name: &str, args_json: &str) -> Result<(), ToolError> {
        if self.get(name).is_none() {
            return Err(ToolError::UnknownTool {
                name: name.to_owned(),
            });
        }
        let value: serde_json::Value =
            serde_json::from_str(args_json).map_err(|e| ToolError::InvalidJson {
                name: name.to_owned(),
                detail: e.to_string(),
            })?;
        if !value.is_object() {
            return Err(ToolError::ArgsNotObject {
                name: name.to_owned(),
            });
        }
        Ok(())
    }
}

/// Specs for the agent's core built-in tools, sorted by name.
///
/// The schemas are honest and minimal: a JSON object whose properties
/// are the tool's inputs, with the genuinely required fields listed
/// in `required` and `additionalProperties: false`. Optional inputs
/// appear in `properties` but not in `required`. Tools whose host
/// run already supplies every input (the ticket root: `git_status`,
/// `project_context`) or whose inputs are all optional (`list_files`,
/// `run_project_command` — `command`, or `program` plus `args`)
/// honestly list an empty `required`.
/// The nine Code-catalogue additions mirror the TS `CodeToolName`
/// caller shapes (`bridge/ports/projects.ts`, `proposals.ts`,
/// `versioning.ts`): ticket arguments carry no root/account, which
/// the run supplies host-side.
pub fn builtin_specs() -> Vec<ToolSpec> {
    let spec = |name: &str, description: &str, schema: &str| ToolSpec {
        name: name.to_owned(),
        description: description.to_owned(),
        input_schema_json: schema.to_owned(),
    };
    vec![
        spec(
            "background_tasks",
            "List background shell tasks, read their incremental output, or kill one by task_id.",
            r#"{"type":"object","properties":{"action":{"type":"string","enum":["list","read","kill"]},"task_id":{"type":"string"}},"required":["action"],"additionalProperties":false}"#,
        ),
        spec(
            "create_directory",
            "Create one empty directory under the workspace. Its parent must exist.",
            r#"{"type":"object","properties":{"path":{"type":"string","minLength":1,"maxLength":1024}},"required":["path"],"additionalProperties":false}"#,
        ),
        spec(
            "edit_file",
            "Replace the unique occurrence of find with replace in a text file.",
            r#"{"type":"object","properties":{"find":{"type":"string"},"path":{"type":"string"},"replace":{"type":"string"}},"required":["path","find","replace"],"additionalProperties":false}"#,
        ),
        spec(
            "find_paths",
            "Find project file paths whose names match a query.",
            r#"{"type":"object","properties":{"include":{"type":"array","items":{"type":"string"}},"query":{"type":"string"}},"required":["query"],"additionalProperties":false}"#,
        ),
        spec(
            "git_status",
            "Report git status for the project root.",
            r#"{"type":"object","properties":{},"required":[],"additionalProperties":false}"#,
        ),
        spec(
            "glob",
            "List files whose paths match a glob pattern.",
            r#"{"type":"object","properties":{"path":{"type":"string"},"pattern":{"type":"string"}},"required":["pattern"],"additionalProperties":false}"#,
        ),
        spec(
            "grep",
            "Search file contents for lines matching a pattern.",
            r#"{"type":"object","properties":{"path":{"type":"string"},"pattern":{"type":"string"}},"required":["pattern"],"additionalProperties":false}"#,
        ),
        spec(
            "list_files",
            "List immediate files and folders in the requested workspace directory.",
            r#"{"type":"object","properties":{"path":{"type":"string"}},"required":[],"additionalProperties":false}"#,
        ),
        spec(
            "project_context",
            "Load project context (instructions, skills, MCP names) for the root.",
            r#"{"type":"object","properties":{},"required":[],"additionalProperties":false}"#,
        ),
        spec(
            "project_matches",
            "Search project file contents for lines matching a query.",
            r#"{"type":"object","properties":{"include":{"type":"array","items":{"type":"string"}},"mode":{"type":"string"},"query":{"type":"string"}},"required":["query"],"additionalProperties":false}"#,
        ),
        spec(
            "read_document",
            "Read a document file, reporting missing/binary/oversized states.",
            r#"{"type":"object","properties":{"path":{"type":"string"}},"required":["path"],"additionalProperties":false}"#,
        ),
        spec(
            "read_file",
            "Read a UTF-8 text file and return its contents.",
            r#"{"type":"object","properties":{"path":{"type":"string"}},"required":["path"],"additionalProperties":false}"#,
        ),
        spec(
            "run_project_command",
            "Run a project command: a command string, or program plus args. Set background=true for long-running processes.",
            r#"{"type":"object","properties":{"args":{"type":"array","items":{"type":"string"}},"background":{"type":"boolean"},"command":{"type":"string"},"program":{"type":"string"}},"required":[],"additionalProperties":false}"#,
        ),
        spec(
            "search_files",
            "Search for a literal query in project text, optionally under a relative folder.",
            r#"{"type":"object","properties":{"include":{"type":"array","items":{"type":"string"}},"mode":{"type":"string"},"path":{"type":"string"},"query":{"type":"string"}},"required":["query"],"additionalProperties":false}"#,
        ),
        spec(
            "shell",
            "Run a shell command and return its output. Set background=true for long-running processes (servers, watchers): returns immediately with a task id to poll via background_tasks.",
            r#"{"type":"object","properties":{"background":{"type":"boolean"},"command":{"type":"string"}},"required":["command"],"additionalProperties":false}"#,
        ),
        spec(
            "stage_document",
            "Stage new content (after; null/absent stages a deletion) for a path.",
            r#"{"type":"object","properties":{"after":{"type":["string","null"]},"content":{"type":"string"},"path":{"type":"string"},"text":{"type":"string"}},"required":["path"],"additionalProperties":false}"#,
        ),
        spec(
            "task",
            "Run a delegated sub-agent task in its own session; returns the sub-agent's final reply.",
            r#"{"type":"object","properties":{"description":{"type":"string"},"prompt":{"type":"string"}},"required":["prompt"],"additionalProperties":false}"#,
        ),
        spec(
            "write_file",
            "Write content to a text file, creating or overwriting it.",
            r#"{"type":"object","properties":{"content":{"type":"string"},"path":{"type":"string"}},"required":["path","content"],"additionalProperties":false}"#,
        ),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spec(name: &str) -> ToolSpec {
        ToolSpec {
            name: name.to_owned(),
            description: format!("{name} description"),
            input_schema_json: r#"{"type":"object"}"#.to_owned(),
        }
    }

    #[test]
    fn register_get_and_sorted_list() {
        let mut reg = ToolRegistry::new();
        reg.register(spec("shell")).unwrap();
        reg.register(spec("read_file")).unwrap();
        reg.register(spec("edit_file")).unwrap();
        assert_eq!(reg.get("shell").unwrap().name, "shell");
        assert!(reg.get("missing").is_none());
        let names: Vec<String> = reg.list().into_iter().map(|s| s.name).collect();
        assert_eq!(names, vec!["edit_file", "read_file", "shell"]);
    }

    #[test]
    fn duplicate_name_is_error() {
        let mut reg = ToolRegistry::new();
        reg.register(spec("shell")).unwrap();
        assert_eq!(
            reg.register(spec("shell")),
            Err(ToolError::DuplicateTool {
                name: "shell".to_owned()
            })
        );
        // The original registration is preserved.
        assert_eq!(reg.list().len(), 1);
    }

    #[test]
    fn empty_name_is_error() {
        let mut reg = ToolRegistry::new();
        assert_eq!(reg.register(spec("")), Err(ToolError::EmptyName));
        assert_eq!(reg.register(spec("  ")), Err(ToolError::EmptyName));
    }

    #[test]
    fn validate_args_checks_existence_and_object_shape() {
        let mut reg = ToolRegistry::new();
        reg.register(spec("shell")).unwrap();
        assert!(reg.validate_args("shell", r#"{"command":"ls"}"#).is_ok());
        assert!(reg.validate_args("shell", "{}").is_ok());
        assert_eq!(
            reg.validate_args("nope", "{}"),
            Err(ToolError::UnknownTool {
                name: "nope".to_owned()
            })
        );
        assert!(matches!(
            reg.validate_args("shell", "not json"),
            Err(ToolError::InvalidJson { .. })
        ));
        for non_object in [r#"["ls"]"#, r#""ls""#, "42", "null", "true"] {
            assert_eq!(
                reg.validate_args("shell", non_object),
                Err(ToolError::ArgsNotObject {
                    name: "shell".to_owned()
                }),
                "{non_object}"
            );
        }
    }

    #[test]
    fn builtin_specs_cover_core_tools_sorted() {
        let specs = builtin_specs();
        let names: Vec<&str> = specs.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(
            names,
            vec![
                "background_tasks",
                "create_directory",
                "edit_file",
                "find_paths",
                "git_status",
                "glob",
                "grep",
                "list_files",
                "project_context",
                "project_matches",
                "read_document",
                "read_file",
                "run_project_command",
                "search_files",
                "shell",
                "stage_document",
                "task",
                "write_file"
            ]
        );
        let mut sorted = names.clone();
        sorted.sort_unstable();
        assert_eq!(names, sorted);
    }

    #[test]
    fn builtin_schemas_are_valid_objects_with_required_fields() {
        for spec in builtin_specs() {
            let value: serde_json::Value = serde_json::from_str(&spec.input_schema_json)
                .unwrap_or_else(|e| panic!("{}: {e}", spec.name));
            assert_eq!(value["type"], "object", "{}", spec.name);
            let required = value["required"]
                .as_array()
                .unwrap_or_else(|| panic!("{}: required missing", spec.name));
            // Empty `required` is honest for host-rooted tools
            // (`git_status`, `project_context`, `list_files`,
            // `run_project_command`); non-empty entries must still
            // name real properties (checked below).
            for field in required {
                let field = field.as_str().unwrap();
                assert!(
                    value["properties"].get(field).is_some(),
                    "{}: required field {field} not in properties",
                    spec.name
                );
            }
            assert!(
                !spec.description.is_empty(),
                "{}: empty description",
                spec.name
            );
        }
    }

    #[test]
    fn builtin_specs_register_cleanly_and_validate() {
        let mut reg = ToolRegistry::new();
        for spec in builtin_specs() {
            reg.register(spec).unwrap();
        }
        assert_eq!(reg.list().len(), 18);
        assert!(
            reg.validate_args("read_file", r#"{"path":"a.txt"}"#)
                .is_ok()
        );
        assert!(reg.validate_args("shell", r#"{"command":"ls"}"#).is_ok());
        assert!(reg.validate_args("list_files", "{}").is_ok());
        assert!(reg.validate_args("git_status", "{}").is_ok());
        assert!(
            reg.validate_args(
                "run_project_command",
                r#"{"program":"cargo","args":["test"]}"#
            )
            .is_ok()
        );
        assert!(
            reg.validate_args("stage_document", r#"{"path":"a.ts","after":"new"}"#)
                .is_ok()
        );
    }
}
