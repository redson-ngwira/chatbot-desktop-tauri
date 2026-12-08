//! Built-in core plugin descriptors.
//!
//! [`core_plugins`] returns manifest descriptors for Redchats' built-in
//! tool groups. These are descriptive only: the `entry` values are logical
//! identifiers for a later host tool-wiring wave, no files exist at those
//! paths in this crate, and nothing here is executed or loadable through
//! `redchats-plugin-host` as-is. The manifests are valid
//! [`PluginManifest`]s so consumers can catalogue them uniformly.

use redchats_plugin::PluginManifest;

/// Manifest descriptors for the built-in core plugins, in catalogue order.
pub fn core_plugins() -> Vec<PluginManifest> {
    [
        (
            "file-tools",
            "Built-in file inspection and editing tools (descriptor only; tool wiring lands in a later wave).",
            "tools/file-tools",
        ),
        (
            "shell-tools",
            "Built-in shell command tools (descriptor only; tool wiring lands in a later wave).",
            "tools/shell-tools",
        ),
        (
            "search-tools",
            "Built-in workspace search tools (descriptor only; tool wiring lands in a later wave).",
            "tools/search-tools",
        ),
    ]
    .into_iter()
    .map(|(name, description, entry)| PluginManifest {
        name: name.to_owned(),
        version: "0.1.0".to_owned(),
        description: Some(description.to_owned()),
        entry: entry.to_owned(),
    })
    .collect()
}

/// Look up one built-in descriptor by name.
pub fn core_plugin(name: &str) -> Option<PluginManifest> {
    core_plugins().into_iter().find(|m| m.name == name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn descriptors_are_valid_unique_and_named() {
        let plugins = core_plugins();
        assert_eq!(plugins.len(), 3);
        let names: Vec<&str> = plugins.iter().map(|m| m.name.as_str()).collect();
        assert_eq!(names, ["file-tools", "shell-tools", "search-tools"]);

        let mut sorted = names.clone();
        sorted.sort_unstable();
        sorted.dedup();
        assert_eq!(sorted.len(), names.len(), "names must be unique");

        for manifest in &plugins {
            manifest.validate().expect("descriptor must validate");
        }
        assert_eq!(
            core_plugin("shell-tools").expect("lookup").entry,
            "tools/shell-tools"
        );
        assert!(core_plugin("absent").is_none());
    }
}
