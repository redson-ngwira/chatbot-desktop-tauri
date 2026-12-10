//! Verification of a plugin directory before it may register.
//!
//! Checks, in order: the `plugin.json` manifest parses and validates
//! (via `redchats-plugin`), the manifest `entry` file exists under the
//! plugin directory, and — when a `plugin.sha256` file is present — its
//! hex contents (first whitespace-separated token) match the SHA-256 of
//! the entry file's bytes (`sha2` is already in the workspace lockfile).

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use redchats_plugin::{ManifestError, PluginManifest};

/// Optional checksum file: hex SHA-256 of the entry file's bytes.
pub const CHECKSUM_FILENAME: &str = "plugin.sha256";

/// Errors while verifying a plugin directory.
#[derive(Debug, thiserror::Error)]
pub enum VerificationError {
    /// The manifest is missing, unparsable, or invalid.
    #[error(transparent)]
    Manifest(#[from] ManifestError),
    /// The manifest `entry` path does not exist under the plugin dir.
    #[error("plugin entry file missing: {path}")]
    EntryMissing {
        /// Expected entry file path.
        path: PathBuf,
    },
    /// The manifest `entry` path exists but is not a regular file.
    #[error("plugin entry is not a file: {path}")]
    EntryNotFile {
        /// Offending entry path.
        path: PathBuf,
    },
    /// A file needed for verification could not be read.
    #[error("failed to read {path}: {source}")]
    Io {
        /// Path that could not be read.
        path: PathBuf,
        /// Underlying I/O error.
        #[source]
        source: io::Error,
    },
    /// `plugin.sha256` does not contain a 64-char hex digest.
    #[error("malformed checksum file {path}: {problem}")]
    MalformedChecksum {
        /// Checksum file path.
        path: PathBuf,
        /// Human-readable description of the problem.
        problem: String,
    },
    /// The entry bytes do not hash to the expected digest.
    #[error("checksum mismatch for {entry}: expected {expected}, computed {actual}")]
    ChecksumMismatch {
        /// Entry file that was hashed.
        entry: PathBuf,
        /// Digest from `plugin.sha256` (lowercase).
        expected: String,
        /// Digest computed from the entry bytes.
        actual: String,
    },
}

/// Result alias for verification.
pub type Result<T> = std::result::Result<T, VerificationError>;

/// Path of the manifest entry file inside `dir`.
pub fn entry_path(dir: &Path, manifest: &PluginManifest) -> PathBuf {
    dir.join(&manifest.entry)
}

/// Verify the plugin at `dir` and return its manifest.
///
/// Verification only checks files on disk; it never executes the entry.
pub fn verify_plugin(dir: &Path) -> Result<PluginManifest> {
    let manifest = PluginManifest::from_dir(dir)?;
    verify_manifest(dir, &manifest)?;
    Ok(manifest)
}

/// Verify `dir` against an already-parsed `manifest`.
pub fn verify_manifest(dir: &Path, manifest: &PluginManifest) -> Result<()> {
    manifest.validate()?;
    let entry = entry_path(dir, manifest);
    if !entry.exists() {
        return Err(VerificationError::EntryMissing { path: entry });
    }
    if !entry.is_file() {
        return Err(VerificationError::EntryNotFile { path: entry });
    }
    verify_checksum(dir, &entry)
}

fn verify_checksum(dir: &Path, entry: &Path) -> Result<()> {
    let checksum_path = dir.join(CHECKSUM_FILENAME);
    if !checksum_path.exists() {
        return Ok(());
    }
    let text = fs::read_to_string(&checksum_path).map_err(|source| VerificationError::Io {
        path: checksum_path.clone(),
        source,
    })?;
    let expected = text
        .split_whitespace()
        .next()
        .ok_or_else(|| VerificationError::MalformedChecksum {
            path: checksum_path.clone(),
            problem: "checksum file is empty".to_owned(),
        })?
        .to_ascii_lowercase();
    if expected.len() != 64 || !expected.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(VerificationError::MalformedChecksum {
            path: checksum_path,
            problem: format!("expected a 64-char hex SHA-256 digest, found {expected:?}"),
        });
    }
    let bytes = fs::read(entry).map_err(|source| VerificationError::Io {
        path: entry.to_path_buf(),
        source,
    })?;
    let actual = sha256_hex(&bytes);
    if actual != expected {
        return Err(VerificationError::ChecksumMismatch {
            entry: entry.to_path_buf(),
            expected,
            actual,
        });
    }
    Ok(())
}

/// Lowercase hex SHA-256 of `data`.
pub fn sha256_hex(data: &[u8]) -> String {
    hex_encode(&Sha256::digest(data))
}

fn hex_encode(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 0x0f) as usize] as char);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    /// SHA-256 of the empty byte string (known-answer vector).
    const EMPTY_SHA256: &str = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    fn write_plugin(dir: &Path, entry_bytes: &[u8]) {
        fs::create_dir_all(dir).expect("mkdir plugin");
        fs::write(
            dir.join("plugin.json"),
            r#"{"name":"demo","version":"1.0.0","entry":"entry.txt"}"#,
        )
        .expect("write manifest");
        fs::write(dir.join("entry.txt"), entry_bytes).expect("write entry");
    }

    #[test]
    fn verifies_manifest_and_existing_entry_without_checksum() {
        let tmp = tempfile::tempdir().expect("tempdir");
        write_plugin(tmp.path(), b"hello");
        let manifest = verify_plugin(tmp.path()).expect("verify ok");
        assert_eq!(manifest.name, "demo");
        assert_eq!(sha256_hex(b""), EMPTY_SHA256);
    }

    #[test]
    fn missing_entry_is_a_typed_error() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let dir = tmp.path();
        fs::write(
            dir.join("plugin.json"),
            r#"{"name":"demo","version":"1.0.0","entry":"absent.txt"}"#,
        )
        .expect("write manifest");
        assert!(matches!(
            verify_plugin(dir),
            Err(VerificationError::EntryMissing { .. })
        ));
    }

    #[test]
    fn checksum_fixture_matches_and_mismatch_is_reported() {
        let tmp = tempfile::tempdir().expect("tempdir");
        write_plugin(tmp.path(), b"");
        fs::write(
            tmp.path().join(CHECKSUM_FILENAME),
            format!("{EMPTY_SHA256}\n"),
        )
        .expect("write checksum");
        verify_plugin(tmp.path()).expect("empty entry matches its hash");

        fs::write(tmp.path().join("entry.txt"), b"tampered").expect("tamper entry");
        match verify_plugin(tmp.path()) {
            Err(VerificationError::ChecksumMismatch {
                expected, actual, ..
            }) => {
                assert_eq!(expected, EMPTY_SHA256);
                assert_ne!(actual, EMPTY_SHA256);
            }
            other => panic!("expected checksum mismatch, got {other:?}"),
        }
    }

    #[test]
    fn malformed_checksum_is_a_typed_error() {
        let tmp = tempfile::tempdir().expect("tempdir");
        write_plugin(tmp.path(), b"data");
        fs::write(tmp.path().join(CHECKSUM_FILENAME), "not-hex\n").expect("write checksum");
        assert!(matches!(
            verify_plugin(tmp.path()),
            Err(VerificationError::MalformedChecksum { .. })
        ));
    }
}
