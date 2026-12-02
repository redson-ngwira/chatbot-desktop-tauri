use serde_json::{Value, json};

use super::super::checks::catalog::Check;

fn tool(name: &str, description: &str, properties: Value, required: &[&str]) -> Value {
    json!({
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {
                "type": "object",
                "properties": properties,
                "required": required,
                "additionalProperties": false
            }
        }
    })
}

pub(super) fn tools(checks: &[Check]) -> Vec<Value> {
    let path = json!({ "type": "string", "description": "Path relative to the selected project" });
    let text = json!({ "type": "string" });
    let mut definitions = vec![
        tool(
            "list_files",
            "List immediate entries. Pass an empty path for the project root.",
            json!({ "path": path }),
            &["path"],
        ),
        tool(
            "read_file",
            "Read a UTF-8 source range with line numbers.",
            json!({
                "path": path,
                "startLine": { "type": "integer", "minimum": 1 },
                "lineCount": { "type": "integer", "minimum": 1, "maximum": 400 }
            }),
            &["path"],
        ),
        tool(
            "search_files",
            "Find literal text in source files under a directory. Use an empty path for the root.",
            json!({ "path": path, "query": text }),
            &["path", "query"],
        ),
        tool(
            "write_file",
            "Stage complete file contents for review.",
            json!({ "path": path, "content": text }),
            &["path", "content"],
        ),
        tool(
            "edit_file",
            "Stage a replacement for one unique exact occurrence. Read the file first.",
            json!({ "path": path, "oldText": text, "newText": text }),
            &["path", "oldText", "newText"],
        ),
    ];
    if !checks.is_empty() {
        definitions.push(tool(
            "run_project_check",
            "Run a supported offline build or test on a disposable snapshot. Set includeProposals to test pending edits.",
            json!({
                "check": { "type": "string", "enum": checks },
                "directory": { "type": "string", "description": "Relative project directory or an empty string for root" },
                "includeProposals": { "type": "boolean" }
            }), &["check", "directory", "includeProposals"],
        ));
    }
    definitions
}
