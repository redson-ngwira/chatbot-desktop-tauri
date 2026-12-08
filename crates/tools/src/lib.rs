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
/// are the tool's inputs (all strings, since the tools operate on
/// paths/patterns/text), with the genuinely required fields listed
/// in `required` and `additionalProperties: false`. Optional inputs
/// appear in `properties` but not in `required`.
pub fn builtin_specs() -> Vec<ToolSpec> {
    let spec = |name: &str, description: &str, schema: &str| ToolSpec {
        name: name.to_owned(),
        description: description.to_owned(),
        input_schema_json: schema.to_owned(),
    };
    vec![
        spec(
            "edit_file",
            "Replace the unique occurrence of find with replace in a text file.",
            r#"{"type":"object","properties":{"find":{"type":"string"},"path":{"type":"string"},"replace":{"type":"string"}},"required":["path","find","replace"],"additionalProperties":false}"#,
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
            "read_file",
            "Read a UTF-8 text file and return its contents.",
            r#"{"type":"object","properties":{"path":{"type":"string"}},"required":["path"],"additionalProperties":false}"#,
        ),
        spec(
            "shell",
            "Run a shell command and return its output.",
            r#"{"type":"object","properties":{"command":{"type":"string"}},"required":["command"],"additionalProperties":false}"#,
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
                "edit_file",
                "glob",
                "grep",
                "read_file",
                "shell",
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
            assert!(!required.is_empty(), "{}: required empty", spec.name);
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
        assert_eq!(reg.list().len(), 6);
        assert!(
            reg.validate_args("read_file", r#"{"path":"a.txt"}"#)
                .is_ok()
        );
        assert!(reg.validate_args("shell", r#"{"command":"ls"}"#).is_ok());
    }
}
