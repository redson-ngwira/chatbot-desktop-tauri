//! Reading and parsing config layers from disk.
//!
//! [`load_layered`] reads each path in order, merging JSON objects via
//! [`merge_values`](crate::layering::merge_values) (later layers win
//! per field; `allowlist` is replaced, not concatenated). Missing files
//! are skipped silently, so callers can pass an ordered list of candidate
//! paths (defaults, user config, project config, ...) without checking
//! existence first. If every path is missing, the result is
//! [`AgentConfig::default`].
//!
//! Each layer may carry a `"version"` envelope field; when present it
//! must equal [`SUPPORTED_VERSION`](crate::SUPPORTED_VERSION). The field
//! is validated and then stripped — it is layer metadata, not an
//! [`AgentConfig`] field. Bad JSON, a non-object top level, or an
//! unsupported version is a [`ConfigError`](crate::ConfigError) naming
//! the offending path.

use std::io;
use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::layering::merge_values;
use crate::{AgentConfig, ConfigError, SUPPORTED_VERSION};

/// Load and merge layered JSON config from `paths`, in order.
///
/// Later layers win per field (see [`merge_values`](crate::layering::merge_values)
/// for the exact rules, including wholesale `allowlist` replacement).
/// Missing files are skipped; fields no layer mentions keep their
/// [`AgentConfig::default`] values.
pub fn load_layered(paths: &[PathBuf]) -> Result<AgentConfig, ConfigError> {
    let mut merged = Value::Object(serde_json::Map::new());
    for path in paths {
        if let Some(layer) = read_layer(path)? {
            merge_values(&mut merged, layer);
        }
    }
    serde_json::from_value(merged).map_err(|source| ConfigError::Invalid { source })
}

/// Read and parse a single config layer.
///
/// Returns `Ok(None)` if the file does not exist. Other I/O failures,
/// malformed JSON, a non-object top level, or an unsupported `"version"`
/// are typed [`ConfigError`]s carrying `path`.
pub fn read_layer(path: &Path) -> Result<Option<Value>, ConfigError> {
    let text = match std::fs::read_to_string(path) {
        Ok(text) => text,
        Err(source) if source.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(source) => {
            return Err(ConfigError::Read {
                path: path.to_path_buf(),
                source,
            });
        }
    };
    parse_layer(&text, path).map(Some)
}

fn parse_layer(text: &str, path: &Path) -> Result<Value, ConfigError> {
    let mut value: Value = serde_json::from_str(text).map_err(|source| {
        ConfigError::Parse {
            path: path.to_path_buf(),
            source,
        }
    })?;
    let Value::Object(map) = &mut value else {
        return Err(ConfigError::NotObject {
            path: path.to_path_buf(),
        });
    };
    if let Some(version) = map.remove("version") {
        let supported = matches!(&version, Value::Number(n) if n.as_u64() == Some(SUPPORTED_VERSION));
        if !supported {
            return Err(ConfigError::UnsupportedVersion {
                path: path.to_path_buf(),
                found: version.to_string(),
                supported: SUPPORTED_VERSION,
            });
        }
    }
    Ok(value)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ApprovalMode;
    use std::fmt::Write as _;

    fn temp_dir(test: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "redchats-config-{}-{test}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("create temp dir");
        dir
    }

    fn write_layer(dir: &Path, name: &str, contents: &str) -> PathBuf {
        let path = dir.join(name);
        std::fs::write(&path, contents).expect("write layer");
        path
    }

    #[test]
    fn later_layers_win_per_field_and_allowlist_is_replaced() {
        let dir = temp_dir("layered");
        let base = write_layer(
            &dir,
            "base.json",
            r#"{"version": 1, "model": "m1", "sandbox": false,
                "allowlist": ["cargo", "git"], "approvalMode": "allowlist"}"#,
        );
        let overlay = write_layer(
            &dir,
            "overlay.json",
            r#"{"model": "m2", "allowlist": ["ls"]}"#,
        );

        let config = load_layered(&[base, overlay]).expect("load layered");
        assert_eq!(config.model.as_deref(), Some("m2")); // overlay wins
        assert!(!config.sandbox); // preserved from base
        assert_eq!(config.approval_mode, ApprovalMode::Allowlist); // preserved
        assert_eq!(config.allowlist, vec!["ls".to_string()]); // replaced

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn missing_files_are_skipped_and_all_missing_gives_default() {
        let dir = temp_dir("missing");
        let present = write_layer(&dir, "present.json", r#"{"model": "m1"}"#);
        let absent = dir.join("absent.json");

        let config = load_layered(&[absent.clone(), present]).expect("load");
        assert_eq!(config.model.as_deref(), Some("m1"));

        let config = load_layered(&[absent]).expect("load all-missing");
        assert_eq!(config, AgentConfig::default());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn bad_json_is_a_typed_error_naming_the_path() {
        let dir = temp_dir("badjson");
        let bad = write_layer(&dir, "bad.json", "{ not json");

        let err = load_layered(std::slice::from_ref(&bad)).expect_err("must fail");
        match &err {
            ConfigError::Parse { path, .. } => assert_eq!(path, &bad),
            other => panic!("expected Parse error, got {other:?}"),
        }
        let mut message = String::new();
        let _ = write!(message, "{err}");
        assert!(message.contains("bad.json"), "message: {message}");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn unsupported_version_is_a_typed_error_naming_the_path() {
        let dir = temp_dir("badversion");
        let bad = write_layer(&dir, "v99.json", r#"{"version": 99, "model": "m"}"#);

        let err = load_layered(std::slice::from_ref(&bad)).expect_err("must fail");
        match &err {
            ConfigError::UnsupportedVersion {
                path,
                found,
                supported,
            } => {
                assert_eq!(path, &bad);
                assert_eq!(found, "99");
                assert_eq!(*supported, SUPPORTED_VERSION);
            }
            other => panic!("expected UnsupportedVersion error, got {other:?}"),
        }

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn non_object_layer_is_rejected() {
        let dir = temp_dir("nonobject");
        let bad = write_layer(&dir, "array.json", r#"["model"]"#);

        let err = load_layered(std::slice::from_ref(&bad)).expect_err("must fail");
        assert!(
            matches!(err, ConfigError::NotObject { ref path } if *path == bad),
            "got {err:?}"
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn invalid_field_value_is_a_typed_error() {
        let dir = temp_dir("badfield");
        let bad = write_layer(
            &dir,
            "badfield.json",
            r#"{"approvalMode": "sometimes"}"#,
        );

        let err = load_layered(&[bad]).expect_err("must fail");
        assert!(
            matches!(err, ConfigError::Invalid { .. }),
            "got {err:?}"
        );

        let _ = std::fs::remove_dir_all(&dir);
    }
}
