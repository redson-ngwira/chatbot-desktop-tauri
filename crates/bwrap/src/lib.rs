//! bubblewrap (`bwrap`) binary location and version probing.
//!
//! This is a standalone helper: it locates the `bwrap` executable on
//! `PATH` and reports its `--version` output. It builds no sandbox
//! plan and runs nothing sandboxed — invocation policy stays with the
//! sandboxing crates. The PATH-scan logic intentionally duplicates the
//! small scan in `redchats-sandboxing` (`find_in_path` /
//! `detect_backend`) so this crate keeps no cross-crate dependency;
//! behaviour is kept identical (same executable test).

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};

/// Facts about a located `bwrap` binary.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BwrapInfo {
    /// Path of the executable found on `PATH`.
    pub path: PathBuf,
    /// Version parsed from `<path> --version`, when the binary ran and
    /// its output looked like a version string.
    pub version: Option<String>,
}

/// Locate an executable `bwrap` on `PATH`.
///
/// Scans `std::env::var_os("PATH")` without any external `which` crate.
/// Returns `None` if `PATH` is unset/empty or no executable match
/// exists. Never panics.
pub fn locate() -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    let dirs: Vec<PathBuf> = std::env::split_paths(&path_var).collect();
    locate_in_dirs("bwrap", &dirs)
}

fn locate_in_dirs(program: &str, dirs: &[PathBuf]) -> Option<PathBuf> {
    if program.contains('/') {
        // A path-like program is checked directly, not via PATH.
        let candidate = PathBuf::from(program);
        return is_executable_file(&candidate).then_some(candidate);
    }
    dirs.iter()
        .map(|dir| dir.join(program))
        .find(|candidate| is_executable_file(candidate))
}

/// Same executable test as `redchats-sandboxing`'s private helper:
/// a regular file with any execute bit set (unix); a regular file
/// elsewhere.
fn is_executable_file(path: &Path) -> bool {
    let Ok(metadata) = std::fs::metadata(path) else {
        return false;
    };
    if !metadata.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        metadata.permissions().mode() & 0o111 != 0
    }
    #[cfg(not(unix))]
    {
        true
    }
}

/// Parse a `bwrap --version` output into a version string.
///
/// Accepts a line starting with `bubblewrap` (or `bwrap`), optionally
/// followed by the word `version` and/or a leading `v`:
///
/// * `"bubblewrap 0.13.0"` → `"0.13.0"`
/// * `"bubblewrap version 0.13.0"` → `"0.13.0"`
/// * `"bubblewrap v0.13.0"` → `"0.13.0"`
///
/// A bare single-token version line (`"0.13.0"`) is also accepted.
/// Anything else (no version token, a non-version word, empty input)
/// yields `None`. A version token starts with a digit and otherwise
/// consists of alphanumerics plus `.`, `-`, `+`.
pub fn parse_version(output: &str) -> Option<String> {
    for line in output.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut tokens = trimmed.split_whitespace();
        let first = tokens.next()?;
        if first.eq_ignore_ascii_case("bubblewrap") || first.eq_ignore_ascii_case("bwrap") {
            let mut tok = tokens.next()?;
            if tok.eq_ignore_ascii_case("version") {
                tok = tokens.next()?;
            }
            return normalize_version(tok);
        }
        if trimmed.split_whitespace().count() == 1
            && let Some(version) = normalize_version(trimmed)
        {
            return Some(version);
        }
    }
    None
}

fn normalize_version(token: &str) -> Option<String> {
    let mut text = token;
    if let Some(rest) = text.strip_prefix('v')
        && rest.chars().next().is_some_and(|c| c.is_ascii_digit())
    {
        text = rest;
    }
    let first_ok = text.chars().next().is_some_and(|c| c.is_ascii_digit());
    let rest_ok = text
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '+'));
    (first_ok && rest_ok).then(|| text.to_owned())
}

/// Locate `bwrap` and, if found, run `<path> --version` and parse the
/// captured output (stdout, then stderr).
///
/// Returns `None` only when no executable `bwrap` is on `PATH`. When a
/// binary is located but cannot be executed or its output does not
/// parse, the result is `Some` with `version: None` — location is a
/// fact, the version is best-effort. Never panics.
pub fn probe() -> Option<BwrapInfo> {
    let path = locate()?;
    let version = Command::new(&path)
        .arg("--version")
        .output()
        .ok()
        .and_then(|out| {
            let mut text = String::from_utf8_lossy(&out.stdout).into_owned();
            text.push('\n');
            text.push_str(&String::from_utf8_lossy(&out.stderr));
            parse_version(&text)
        });
    Some(BwrapInfo { path, version })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_version_bubblewrap_line() {
        assert_eq!(
            parse_version("bubblewrap 0.13.0\n"),
            Some("0.13.0".to_string())
        );
        assert_eq!(
            parse_version("bubblewrap 0.13.0 (Linux)"),
            Some("0.13.0".to_string())
        );
        assert_eq!(
            parse_version("bubblewrap 0.10.0\nextra line"),
            Some("0.10.0".to_string())
        );
    }

    #[test]
    fn parse_version_variants() {
        assert_eq!(
            parse_version("bubblewrap version 0.11.0"),
            Some("0.11.0".to_string())
        );
        assert_eq!(
            parse_version("bubblewrap v0.12.0"),
            Some("0.12.0".to_string())
        );
        assert_eq!(parse_version("bwrap 0.9.0"), Some("0.9.0".to_string()));
        assert_eq!(parse_version("0.13.0"), Some("0.13.0".to_string()));
        assert_eq!(
            parse_version("  bubblewrap   0.13.0  "),
            Some("0.13.0".to_string())
        );
        assert_eq!(parse_version("Bubblewrap 1.2.3"), Some("1.2.3".to_string()));
    }

    #[test]
    fn parse_version_rejects_non_versions() {
        assert_eq!(parse_version(""), None);
        assert_eq!(parse_version("hello world"), None);
        assert_eq!(parse_version("bubblewrap"), None);
        assert_eq!(parse_version("bubblewrap alpha"), None);
        assert_eq!(parse_version("not-a-version"), None);
    }

    #[test]
    fn locate_never_panics_and_found_path_exists() {
        // Mirrors the `redchats-sandboxing` detect test contract: never
        // panic; if a path is reported, it exists and is a bwrap file.
        if let Some(path) = locate() {
            assert!(path.is_file(), "located bwrap must exist: {path:?}");
            assert_eq!(
                path.file_name().map(|n| n.to_string_lossy().into_owned()),
                Some("bwrap".to_string())
            );
        }
    }

    #[test]
    fn probe_never_panics_and_found_path_exists() {
        if let Some(info) = probe() {
            assert!(
                info.path.is_file(),
                "probed bwrap must exist: {:?}",
                info.path
            );
            if let Some(version) = &info.version {
                assert!(!version.is_empty());
                assert!(
                    version.chars().next().is_some_and(|c| c.is_ascii_digit()),
                    "parsed version should start with a digit: {version}"
                );
            }
        }
    }

    #[test]
    fn locate_in_dirs_missing_and_found() {
        assert_eq!(
            locate_in_dirs("bwrap", &[PathBuf::from("/nonexistent-dir-xyz")]),
            None
        );
        // Host-independent sanity: `sh` is on PATH on any sane unix box;
        // only assert when found (mirrors the sandboxing crate's test).
        let path_var = std::env::var_os("PATH").unwrap_or_default();
        let dirs: Vec<PathBuf> = std::env::split_paths(&path_var).collect();
        if let Some(found) = locate_in_dirs("sh", &dirs) {
            assert!(found.is_file());
        }
    }
}
