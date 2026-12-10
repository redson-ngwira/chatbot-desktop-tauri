//! In-memory plugin registry.
//!
//! [`PluginHost::load_plugin`] verifies a plugin directory (see
//! [`crate::verification`]) and registers it enabled. Loading never
//! executes plugin code: a [`LoadedPlugin`] is a verified manifest plus
//! its directory, ready for a later tool-wiring wave to consume.
//! Disabled plugins stay listed, marked `enabled: false`.

use std::path::{Path, PathBuf};

use redchats_plugin::PluginManifest;

use crate::verification::{VerificationError, verify_plugin};

/// A verified plugin registered with a [`PluginHost`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LoadedPlugin {
    /// Validated manifest from the plugin directory.
    pub manifest: PluginManifest,
    /// Plugin directory the manifest was loaded from.
    pub dir: PathBuf,
}

/// A plugin as returned by [`PluginHost::list`], including its state.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ListedPlugin {
    /// Validated manifest.
    pub manifest: PluginManifest,
    /// Plugin directory.
    pub dir: PathBuf,
    /// Whether the plugin is currently enabled.
    pub enabled: bool,
}

#[derive(Debug, Clone)]
struct HostedPlugin {
    loaded: LoadedPlugin,
    enabled: bool,
}

/// Errors from registry operations.
#[derive(Debug, thiserror::Error)]
pub enum HostError {
    /// The plugin directory failed verification.
    #[error(transparent)]
    Verification(#[from] VerificationError),
    /// A plugin with this manifest name is already registered.
    #[error("plugin `{name}` is already loaded")]
    DuplicatePlugin {
        /// Duplicate manifest name.
        name: String,
    },
    /// No loaded plugin has this manifest name.
    #[error("unknown plugin `{name}`")]
    UnknownPlugin {
        /// Name that was looked up.
        name: String,
    },
}

/// Result alias for registry operations.
pub type Result<T> = std::result::Result<T, HostError>;

/// Registry of verified plugins, kept entirely in memory.
#[derive(Debug, Clone, Default)]
pub struct PluginHost {
    plugins: Vec<HostedPlugin>,
}

impl PluginHost {
    /// Create an empty registry.
    pub fn new() -> Self {
        Self::default()
    }

    /// Verify the plugin at `dir` and register it enabled.
    ///
    /// Fails when verification fails or a plugin with the same manifest
    /// `name` is already loaded.
    pub fn load_plugin(&mut self, dir: &Path) -> Result<LoadedPlugin> {
        let manifest = verify_plugin(dir)?;
        if self
            .plugins
            .iter()
            .any(|p| p.loaded.manifest.name == manifest.name)
        {
            return Err(HostError::DuplicatePlugin {
                name: manifest.name,
            });
        }
        let loaded = LoadedPlugin {
            manifest,
            dir: dir.to_path_buf(),
        };
        self.plugins.push(HostedPlugin {
            loaded: loaded.clone(),
            enabled: true,
        });
        Ok(loaded)
    }

    /// Mark a plugin enabled (idempotent).
    pub fn enable(&mut self, name: &str) -> Result<()> {
        self.set_enabled(name, true)
    }

    /// Mark a plugin disabled (idempotent). It stays in [`Self::list`].
    pub fn disable(&mut self, name: &str) -> Result<()> {
        self.set_enabled(name, false)
    }

    fn set_enabled(&mut self, name: &str, enabled: bool) -> Result<()> {
        let plugin = self
            .plugins
            .iter_mut()
            .find(|p| p.loaded.manifest.name == name)
            .ok_or_else(|| HostError::UnknownPlugin {
                name: name.to_owned(),
            })?;
        plugin.enabled = enabled;
        Ok(())
    }

    /// Whether the named plugin is enabled, or `None` if not loaded.
    pub fn is_enabled(&self, name: &str) -> Option<bool> {
        self.plugins
            .iter()
            .find(|p| p.loaded.manifest.name == name)
            .map(|p| p.enabled)
    }

    /// Look up a loaded plugin by manifest name.
    pub fn get(&self, name: &str) -> Option<ListedPlugin> {
        self.plugins
            .iter()
            .find(|p| p.loaded.manifest.name == name)
            .map(listed)
    }

    /// All registered plugins in load order; disabled ones are marked.
    pub fn list(&self) -> Vec<ListedPlugin> {
        self.plugins.iter().map(listed).collect()
    }

    /// Number of registered plugins (including disabled ones).
    pub fn len(&self) -> usize {
        self.plugins.len()
    }

    /// Whether no plugins are registered.
    pub fn is_empty(&self) -> bool {
        self.plugins.is_empty()
    }
}

fn listed(plugin: &HostedPlugin) -> ListedPlugin {
    ListedPlugin {
        manifest: plugin.loaded.manifest.clone(),
        dir: plugin.loaded.dir.clone(),
        enabled: plugin.enabled,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn write_plugin(dir: &Path, name: &str, entry: Option<&str>) {
        fs::create_dir_all(dir).expect("mkdir plugin");
        let entry = entry.unwrap_or("entry.txt");
        fs::write(
            dir.join("plugin.json"),
            format!(r#"{{"name":"{name}","version":"1.0.0","entry":"{entry}"}}"#),
        )
        .expect("write manifest");
        if entry != "absent.txt" {
            fs::write(dir.join("entry.txt"), b"entry").expect("write entry");
        }
    }

    #[test]
    fn load_enable_disable_and_listing() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let demo_dir = tmp.path().join("demo");
        write_plugin(&demo_dir, "demo", None);
        let other_dir = tmp.path().join("other");
        write_plugin(&other_dir, "other", None);

        let mut host = PluginHost::new();
        assert!(host.is_empty());
        let loaded = host.load_plugin(&demo_dir).expect("load demo");
        assert_eq!(loaded.manifest.name, "demo");
        assert_eq!(loaded.dir, demo_dir);
        host.load_plugin(&other_dir).expect("load other");

        assert_eq!(host.len(), 2);
        assert_eq!(host.is_enabled("demo"), Some(true));

        host.disable("demo").expect("disable demo");
        assert_eq!(host.is_enabled("demo"), Some(false));
        let listed = host.list();
        assert_eq!(listed.len(), 2);
        assert_eq!(listed[0].manifest.name, "demo");
        assert!(!listed[0].enabled, "disabled plugin is listed but marked");
        assert!(listed[1].enabled);

        host.enable("demo").expect("re-enable demo");
        assert!(host.get("demo").expect("get demo").enabled);
    }

    #[test]
    fn entry_missing_duplicate_and_unknown_are_errors() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let broken_dir = tmp.path().join("broken");
        write_plugin(&broken_dir, "broken", Some("absent.txt"));

        let mut host = PluginHost::new();
        assert!(matches!(
            host.load_plugin(&broken_dir),
            Err(HostError::Verification(
                VerificationError::EntryMissing { .. }
            ))
        ));
        assert!(host.is_empty(), "failed load must not register");

        let demo_dir = tmp.path().join("demo");
        write_plugin(&demo_dir, "demo", None);
        host.load_plugin(&demo_dir).expect("load demo");
        assert!(matches!(
            host.load_plugin(&demo_dir),
            Err(HostError::DuplicatePlugin { .. })
        ));
        assert!(matches!(
            host.disable("nope"),
            Err(HostError::UnknownPlugin { .. })
        ));
        assert_eq!(host.is_enabled("nope"), None);
    }
}
