//! Plugin manifest: the `plugin.json` descriptor of a plugin directory.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// File name of the manifest inside a plugin directory.
pub const MANIFEST_FILENAME: &str = "plugin.json";

/// Errors while parsing or validating a [`PluginManifest`].
#[derive(Debug, thiserror::Error)]
pub enum ManifestError {
    /// The manifest text is not valid JSON for a manifest.
    #[error("invalid plugin manifest JSON: {0}")]
    Json(#[from] serde_json::Error),
    /// No `plugin.json` exists in the plugin directory.
    #[error("plugin manifest not found: {path}")]
    MissingManifest {
        /// Expected manifest path.
        path: PathBuf,
    },
    /// The manifest file exists but could not be read.
    #[error("failed to read plugin manifest {path}: {source}")]
    Io {
        /// Manifest path.
        path: PathBuf,
        /// Underlying I/O error.
        #[source]
        source: io::Error,
    },
    /// `name` is empty or whitespace-only.
    #[error("plugin manifest `name` is empty")]
    EmptyName,
    /// `version` is empty or whitespace-only.
    #[error("plugin manifest `version` is empty")]
    EmptyVersion,
    /// `entry` is empty, absolute, or escapes the plugin directory.
    #[error("invalid plugin entry `{entry}`: {problem}")]
    InvalidEntry {
        /// Offending entry value.
        entry: String,
        /// Human-readable description of the problem.
        problem: String,
    },
}

/// Result alias for manifest operations.
pub type Result<T> = std::result::Result<T, ManifestError>;

/// Descriptor of a plugin, parsed from its `plugin.json`.
///
/// Unknown JSON fields are ignored so newer manifests stay readable.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct PluginManifest {
    /// Plugin name (registry identity in the plugin host).
    pub name: String,
    /// Plugin version string (opaque, must be non-empty).
    pub version: String,
    /// Optional human-readable description.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// Entry path relative to the plugin directory, e.g. `main.rs` or
    /// `bin/plugin-entry`. Must not be absolute or contain `..`.
    pub entry: String,
}

impl PluginManifest {
    /// Parse a manifest from JSON text and validate it.
    pub fn from_json(text: &str) -> Result<Self> {
        let manifest: Self = serde_json::from_str(text)?;
        manifest.validate()?;
        Ok(manifest)
    }

    /// Load and validate `<dir>/plugin.json`.
    pub fn from_dir(dir: &Path) -> Result<Self> {
        let path = dir.join(MANIFEST_FILENAME);
        let text = fs::read_to_string(&path).map_err(|source| {
            if source.kind() == io::ErrorKind::NotFound {
                ManifestError::MissingManifest { path: path.clone() }
            } else {
                ManifestError::Io {
                    path: path.clone(),
                    source,
                }
            }
        })?;
        Self::from_json(&text)
    }

    /// Check name/version are non-empty and `entry` stays inside the
    /// plugin directory (relative, no `..` segments).
    pub fn validate(&self) -> Result<()> {
        if self.name.trim().is_empty() {
            return Err(ManifestError::EmptyName);
        }
        if self.version.trim().is_empty() {
            return Err(ManifestError::EmptyVersion);
        }
        validate_entry(&self.entry)
    }
}

fn validate_entry(entry: &str) -> Result<()> {
    let invalid = |problem: &str| ManifestError::InvalidEntry {
        entry: entry.to_owned(),
        problem: problem.to_owned(),
    };
    if entry.trim().is_empty() {
        return Err(invalid("entry is empty"));
    }
    if entry.contains('\0') {
        return Err(invalid("entry contains a NUL byte"));
    }
    if Path::new(entry).is_absolute() {
        return Err(invalid("entry must be a relative path"));
    }
    // Split on both separators so `..\evil` is rejected on every platform.
    for part in entry.split(['/', '\\']) {
        if part == ".." {
            return Err(invalid("entry must not contain `..`"));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn manifest(name: &str, version: &str, entry: &str) -> PluginManifest {
        PluginManifest {
            name: name.to_owned(),
            version: version.to_owned(),
            description: None,
            entry: entry.to_owned(),
        }
    }

    #[test]
    fn parses_json_text_and_dir() {
        let parsed = PluginManifest::from_json(
            r#"{"name":"demo","version":"1.2.3","description":"Demo plugin","entry":"src/main.rs"}"#,
        )
        .expect("parse manifest");
        assert_eq!(parsed.name, "demo");
        assert_eq!(parsed.version, "1.2.3");
        assert_eq!(parsed.description.as_deref(), Some("Demo plugin"));
        assert_eq!(parsed.entry, "src/main.rs");

        let tmp = tempfile::tempdir().expect("tempdir");
        fs::write(
            tmp.path().join(MANIFEST_FILENAME),
            r#"{"name":"from-dir","version":"0.1.0","entry":"entry.txt"}"#,
        )
        .expect("write manifest");
        let loaded = PluginManifest::from_dir(tmp.path()).expect("load from dir");
        assert_eq!(loaded.name, "from-dir");
        assert!(loaded.description.is_none());
    }

    #[test]
    fn rejects_invalid_json_missing_manifest_and_empty_fields() {
        assert!(matches!(
            PluginManifest::from_json("{not json"),
            Err(ManifestError::Json(_))
        ));

        let tmp = tempfile::tempdir().expect("tempdir");
        assert!(matches!(
            PluginManifest::from_dir(tmp.path()),
            Err(ManifestError::MissingManifest { .. })
        ));

        assert!(matches!(
            manifest("", "1.0.0", "entry").validate(),
            Err(ManifestError::EmptyName)
        ));
        assert!(matches!(
            manifest("demo", " ", "entry").validate(),
            Err(ManifestError::EmptyVersion)
        ));
        assert!(matches!(
            PluginManifest::from_json(r#"{"name":"d","version":"1","entry":""}"#),
            Err(ManifestError::InvalidEntry { .. })
        ));
    }

    #[test]
    fn rejects_absolute_and_parent_escaping_entries() {
        for entry in ["/etc/passwd", "../evil", "sub/../../evil", "..\\evil"] {
            assert!(
                matches!(
                    manifest("demo", "1.0.0", entry).validate(),
                    Err(ManifestError::InvalidEntry { .. })
                ),
                "{entry}"
            );
        }
        for entry in ["entry.txt", "bin/plugin-entry", "./entry.txt"] {
            assert!(
                manifest("demo", "1.0.0", entry).validate().is_ok(),
                "{entry}"
            );
        }
    }
}
