//! Local file export for [`DiagnosticBundle`]s.
//!
//! [`write_bundle`] creates missing parent directories and writes the
//! bundle as pretty JSON (with a trailing newline). This is the only
//! export in this wave: no network upload, no spooling, no retries —
//! failures surface immediately as [`DiagError`]s for the caller to log
//! or retry as it sees fit.

use std::fs;
use std::path::{Path, PathBuf};

use thiserror::Error;

use crate::DiagnosticBundle;

/// Errors from serialising or writing a diagnostics bundle.
#[derive(Debug, Error)]
pub enum DiagError {
    #[error("failed to serialize diagnostic bundle: {0}")]
    Serialize(#[from] serde_json::Error),

    #[error("failed to create parent directory {path}: {source}")]
    CreateDir {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },

    #[error("failed to write diagnostic bundle to {path}: {source}")]
    Write {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
}

/// Write `bundle` as pretty JSON to `path`, creating parent directories
/// as needed. Overwrites any existing file at `path`.
pub fn write_bundle(path: impl AsRef<Path>, bundle: &DiagnosticBundle) -> Result<(), DiagError> {
    let path = path.as_ref();

    if let Some(parent) = path.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent).map_err(|source| DiagError::CreateDir {
            path: parent.to_path_buf(),
            source,
        })?;
    }

    let mut text = bundle.to_json_pretty()?;
    text.push('\n');

    fs::write(path, text).map_err(|source| DiagError::Write {
        path: path.to_path_buf(),
        source,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    /// Unique temp directory per test invocation (pid + clock nanos in
    /// test code only; library code never reads the wall clock).
    fn unique_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!(
            "redchats-diagnostics-{label}-{}-{nanos}",
            std::process::id()
        ))
    }

    fn sample_bundle() -> DiagnosticBundle {
        DiagnosticBundle::new(
            42,
            vec![serde_json::json!({"name": "app.started", "ts_ms": 7})],
            serde_json::json!({"counters": {"starts": 1}}),
        )
    }

    #[test]
    fn write_then_read_roundtrips_and_creates_parents() {
        let dir = unique_temp_dir("roundtrip");
        let path = dir.join("nested").join("deep").join("bundle.json");
        let bundle = sample_bundle();

        let result = write_bundle(&path, &bundle);
        assert!(result.is_ok(), "{result:?}");
        assert!(path.is_file(), "parent dirs should have been created");

        let text = fs::read_to_string(&path).unwrap();
        assert!(text.ends_with('\n'));
        assert!(text.contains("\"generated_at_ms\""));

        let parsed: DiagnosticBundle = serde_json::from_str(&text).unwrap();
        assert_eq!(parsed, bundle);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn write_overwrites_existing_file() {
        let dir = unique_temp_dir("overwrite");
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("bundle.json");
        fs::write(&path, "stale contents").unwrap();

        write_bundle(&path, &sample_bundle()).unwrap();

        let parsed: DiagnosticBundle =
            serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(parsed.generated_at_ms, 42);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn writing_to_a_directory_path_is_a_write_error() {
        let dir = unique_temp_dir("is-a-dir");
        fs::create_dir_all(&dir).unwrap();

        let err = write_bundle(&dir, &sample_bundle()).unwrap_err();
        assert!(
            matches!(err, DiagError::Write { .. }),
            "expected Write error, got: {err:?}"
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn parent_that_is_a_file_is_a_create_dir_error() {
        let dir = unique_temp_dir("parent-is-file");
        fs::create_dir_all(&dir).unwrap();
        let file_path = dir.join("not-a-dir");
        fs::write(&file_path, "x").unwrap();

        let err = write_bundle(file_path.join("bundle.json"), &sample_bundle()).unwrap_err();
        assert!(
            matches!(err, DiagError::CreateDir { .. }),
            "expected CreateDir error, got: {err:?}"
        );

        let _ = fs::remove_dir_all(&dir);
    }
}
