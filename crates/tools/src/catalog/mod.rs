//! Rendering a tool registry as a text catalog for prompts/messages.

use crate::{ToolRegistry, ToolSpec};

/// Render `registry` as `name: description` lines, sorted by tool
/// name (the registry's listing order), joined with `\n` and with no
/// trailing newline. An empty registry renders as an empty string.
pub fn catalog_text(registry: &ToolRegistry) -> String {
    registry
        .list()
        .iter()
        .map(|spec: &ToolSpec| format!("{}: {}", spec.name, spec.description))
        .collect::<Vec<String>>()
        .join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ToolRegistry;

    fn spec(name: &str, description: &str) -> ToolSpec {
        ToolSpec {
            name: name.to_owned(),
            description: description.to_owned(),
            input_schema_json: r#"{"type":"object"}"#.to_owned(),
        }
    }

    #[test]
    fn renders_sorted_name_description_lines() {
        let mut reg = ToolRegistry::new();
        reg.register(spec("shell", "Run a shell command.")).unwrap();
        reg.register(spec("read_file", "Read a text file."))
            .unwrap();
        reg.register(spec("glob", "Match file paths.")).unwrap();
        assert_eq!(
            catalog_text(&reg),
            "glob: Match file paths.\nread_file: Read a text file.\nshell: Run a shell command."
        );
    }

    #[test]
    fn empty_registry_renders_empty_string() {
        assert_eq!(catalog_text(&ToolRegistry::new()), "");
    }

    #[test]
    fn single_tool_has_no_trailing_newline() {
        let mut reg = ToolRegistry::new();
        reg.register(spec("shell", "Run a shell command.")).unwrap();
        assert_eq!(catalog_text(&reg), "shell: Run a shell command.");
    }
}
