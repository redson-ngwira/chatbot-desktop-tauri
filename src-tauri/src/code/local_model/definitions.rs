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

pub(super) fn tools(checks: &[Check], workspace_commands: bool) -> Vec<Value> {
    let path = json!({ "type": "string", "description": "Path relative to the selected project" });
    let text = json!({ "type": "string" });
    let mut definitions = vec![
        tool(
            "list_files",
            "List working files and this task’s proposed files. Omit the path or use a dot for the project root.",
            json!({ "path": path }),
            &[],
        ),
        tool(
            "read_file",
            "Read a UTF-8 source range with line numbers. Your task’s proposed version takes precedence.",
            json!({
                "path": path,
                "startLine": { "type": "integer", "minimum": 1 },
                "lineCount": { "type": "integer", "minimum": 1, "maximum": 400 }
            }),
            &["path"],
        ),
        tool(
            "search_files",
            "Find literal text in working files and this task’s proposals. Omit the path or use a dot for the root.",
            json!({ "path": path, "query": text }),
            &["query"],
        ),
        tool(
            "create_directory",
            "Create one empty directory inside the selected project with approval. The parent must exist. Ask for a folder name if missing.",
            json!({ "path": path }),
            &["path"],
        ),
        tool(
            "write_file",
            "Stage complete file contents for review.",
            json!({ "path": path, "content": text }),
            &["path", "content"],
        ),
        tool(
            "edit_file",
            "Stage a replacement for one unique exact occurrence in this task’s proposal or the working file. Read it first.",
            json!({ "path": path, "oldText": text, "newText": text }),
            &["path", "oldText", "newText"],
        ),
    ];
    if !checks.is_empty() {
        definitions.push(tool(
            "run_project_check",
            "Run a supported offline build or test on a disposable snapshot. Set includeProposals to test pending edits from this task.",
            json!({
                "check": { "type": "string", "enum": checks },
                "directory": { "type": "string", "description": "Relative project directory or an empty string for root" },
                "includeProposals": { "type": "boolean" }
            }), &["check", "directory", "includeProposals"],
        ));
    }
    if workspace_commands {
        definitions.push(tool(
            "run_project_command",
            "Run one installed executable or ./project-script with literal arguments in an isolated offline workspace snapshot. Use the project's documented build and test commands. Output returns to the task and snapshot writes are discarded.",
            json!({
                "program": { "type": "string", "maxLength": 160, "description": "Executable name on the isolated PATH or ./path relative to the working directory" },
                "args": { "type": "array", "maxItems": 32, "items": { "type": "string", "maxLength": 1024 } },
                "directory": { "type": "string", "maxLength": 1024, "description": "Relative project directory or an empty string for root" },
                "includeProposals": { "type": "boolean" }
            }), &["program", "args", "directory", "includeProposals"],
        ));
    }
    definitions
}
