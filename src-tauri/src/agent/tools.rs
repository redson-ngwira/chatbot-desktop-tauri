//! Host tool-catalogue seam over the real `redchats-tools` crate.
//!
//! [`catalogue`] returns `redchats_tools::builtin_specs()` verbatim
//! (the same specs `tickets::registry` registers and the execution
//! capabilities catalogue lists); [`lookup`] / [`is_known_tool`] are
//! thin lookups over it — no parallel registry is kept. [`kind_for`]
//! is the host kind partition the approval matrix consumes (edits:
//! `write_file`/`edit_file`/`stage_document`/`create_directory`; checks:
//! `shell`/`run_project_command`; every other builtin is a read),
//! shared with the `approvals` seam. Tool *dispatch* lives in
//! `tickets/dispatch.rs`; this module only describes the catalogue.

use redchats_code_core::policy::ToolKind;
use redchats_tools::{ToolSpec, builtin_specs};

/// The built-in tool catalogue (`redchats-tools` `builtin_specs`).
pub fn catalogue() -> Vec<ToolSpec> {
    builtin_specs()
}

/// The spec for `name`, if it is a built-in tool.
pub fn lookup(name: &str) -> Option<ToolSpec> {
    catalogue().into_iter().find(|spec| spec.name == name)
}

/// Whether `name` is a built-in tool.
pub fn is_known_tool(name: &str) -> bool {
    lookup(name).is_some()
}

/// Host kind partition for a (validated) builtin tool name.
pub fn kind_for(tool: &str) -> ToolKind {
    match tool {
        "write_file" | "edit_file" | "stage_document" | "create_directory" => ToolKind::Edit,
        "shell" | "run_project_command" => ToolKind::Check,
        _ => ToolKind::Read,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_builtin_spec_resolves_and_unknown_names_are_rejected() {
        let specs = catalogue();
        assert!(!specs.is_empty());
        for spec in &specs {
            assert!(is_known_tool(&spec.name), "{} must resolve", spec.name);
            assert_eq!(lookup(&spec.name).as_ref(), Some(spec));
        }
        assert!(!is_known_tool("definitely_not_a_tool"));
        assert_eq!(lookup("definitely_not_a_tool"), None);
        assert!(!is_known_tool(""));
    }

    #[test]
    fn catalogue_names_are_unique() {
        let specs = catalogue();
        let mut names: Vec<&str> = specs.iter().map(|s| s.name.as_str()).collect();
        let total = names.len();
        names.sort_unstable();
        names.dedup();
        assert_eq!(names.len(), total);
    }

    #[test]
    fn kind_partition_matches_host_rules() {
        assert_eq!(kind_for("read_file"), ToolKind::Read);
        assert_eq!(kind_for("list_files"), ToolKind::Read);
        assert_eq!(kind_for("write_file"), ToolKind::Edit);
        assert_eq!(kind_for("edit_file"), ToolKind::Edit);
        assert_eq!(kind_for("stage_document"), ToolKind::Edit);
        assert_eq!(kind_for("shell"), ToolKind::Check);
        assert_eq!(kind_for("run_project_command"), ToolKind::Check);
    }
}
