//! Tool binding names: how a catalog tool (`server`, `tool`) is flattened
//! into the single namespace used when MCP tools sit next to built-in
//! tools (e.g. in a model's tool list).

/// Sanitised `"{server}__{tool}"` binding name.
///
/// Every character outside `[A-Za-z0-9_-]` becomes `_`, per component, so
/// names like `my.server` / `list.files!` cannot collide with the `__`
/// separator of a neighbouring pair or smuggle punctuation into
/// tool-name grammars that restrict their alphabet. The mapping is
/// deterministic and total (empty components simply contribute nothing).
pub fn tool_binding_name(server: &str, tool: &str) -> String {
    format!("{}__{}", sanitize(server), sanitize(tool))
}

fn sanitize(component: &str) -> String {
    component
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch == '_' || ch == '-' {
                ch
            } else {
                '_'
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn joins_server_and_tool_with_double_underscore() {
        assert_eq!(tool_binding_name("fake", "echo"), "fake__echo");
    }

    #[test]
    fn sanitises_punctuation_per_component() {
        assert_eq!(
            tool_binding_name("my.server", "list.files!"),
            "my_server__list_files_"
        );
        assert_eq!(tool_binding_name("a/b c", "d:e"), "a_b_c__d_e");
    }

    #[test]
    fn keeps_already_valid_names_unchanged() {
        assert_eq!(tool_binding_name("srv-1", "tool_2"), "srv-1__tool_2");
    }
}
