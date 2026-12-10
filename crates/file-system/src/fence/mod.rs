//! Path fence, delegated to `redchats-code-core`.
//!
//! Wrap evidence — the code-core functions this module delegates to
//! (all in `crates/code-core/src/paths.rs`):
//!
//! * [`resolve`] — lexical rejection (empty / absolute / non-`Normal`
//!   component such as `..` or `.` / too long / too deep / excluded
//!   name / Windows reserved or banned spelling) **plus** symlink-
//!   component rejection **plus** canonical containment of the deepest
//!   existing ancestor inside the canonicalised root;
//! * [`CheckedTarget::recheck`] — re-resolve immediately before a read
//!   or write so a swapped-in symlink component fails closed;
//! * [`PathError`] — the typed error surface, re-exported and wrapped
//!   by [`FenceError`].
//!
//! Consequences worth knowing: the fence is stricter than pure
//! containment. `./a.txt`, `a/../a.txt` and `.env` are rejected even
//! though they name files inside the root, because code-core's
//! lexical rules reject them first. That is intentional — callers get
//! exactly the host's fence, not a second, diverging one.
//!
//! Relative paths delegate to [`resolve`] directly. Absolute paths are
//! first reduced to a relative remainder (against the root as supplied,
//! or against the canonicalised root via the canonicalised candidate)
//! and then delegate the same way, so an absolute path *inside* the
//! root is accepted while one outside is [`FenceError::OutsideRoot`].

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

pub use redchats_code_core::paths::{CheckedTarget, PathError, resolve};

/// Every fence/IO rejection from this crate, as a handleable enum.
///
/// Most variants arrive unchanged from code-core's [`PathError`] via
/// the transparent [`FenceError::Fence`] variant; the rest are this
/// crate's own reading rules (size cap, strict UTF-8, regular file).
#[derive(Debug, thiserror::Error)]
pub enum FenceError {
    /// A code-core fence rejection (escape, symlink component,
    /// excluded name, …) — see [`PathError`].
    #[error(transparent)]
    Fence(#[from] PathError),
    /// An absolute path that is not inside the root (and therefore
    /// never reached code-core's `resolve`).
    #[error("path escapes the project root")]
    OutsideRoot,
    /// The file is larger than the caller's `max_bytes` cap.
    #[error("file is {bytes} bytes (max {max_bytes})")]
    TooLarge { bytes: u64, max_bytes: u64 },
    /// The file bytes are not valid UTF-8 (strict — see
    /// [`read_text_allowed`]).
    #[error("file is not valid UTF-8")]
    NotUtf8,
    /// The checked path exists but is not a regular file.
    #[error("path is not a regular file")]
    NotRegularFile,
    /// Underlying IO failure not already described by [`PathError`].
    #[error(transparent)]
    Io(#[from] std::io::Error),
}

/// Resolve `path` under `root` through the code-core fence.
///
/// Relative paths delegate directly; absolute paths are reduced to a
/// root-relative remainder first (see module docs). Returns the
/// code-core [`CheckedTarget`]; callers that mutate must re-run
/// [`CheckedTarget::recheck`] on it immediately beforehand.
pub(crate) fn resolve_target(root: &Path, path: &Path) -> Result<CheckedTarget, FenceError> {
    if path.is_absolute() {
        if let Ok(relative) = path.strip_prefix(root) {
            return Ok(resolve(root, relative)?);
        }
        if let Ok(canonical_root) = root.canonicalize()
            && let Some(canonical) = canonical_candidate(path)
            && let Ok(relative) = canonical.strip_prefix(&canonical_root)
        {
            return Ok(resolve(root, relative)?);
        }
        return Err(FenceError::OutsideRoot);
    }
    Ok(resolve(root, path)?)
}

/// Canonicalise the deepest existing ancestor of `path` and re-append
/// the not-yet-existing suffix — the same walk code-core's private
/// `checked_absolute` performs, reused here only to reduce an absolute
/// candidate to a root-relative remainder for [`resolve`].
fn canonical_candidate(path: &Path) -> Option<PathBuf> {
    let mut existing = path.to_path_buf();
    let mut suffix: Vec<std::ffi::OsString> = Vec::new();
    loop {
        if fs::symlink_metadata(&existing).is_ok() {
            let mut out = existing.canonicalize().ok()?;
            for part in suffix.iter().rev() {
                out.push(part);
            }
            return Some(out);
        }
        suffix.push(existing.file_name()?.to_os_string());
        existing = existing.parent()?.to_path_buf();
    }
}

/// Check that `path` is allowed under `root`, returning the checked
/// absolute path to use.
///
/// The returned path comes from code-core's [`CheckedTarget::path`]:
/// the canonicalised deepest existing ancestor inside the canonical
/// root, with any not-yet-existing suffix re-appended. relative paths
/// and absolute-inside paths are accepted; escapes, absolute-outside
/// paths, symlink components and code-core's lexical rejections are
/// [`FenceError`]s.
pub fn check_allowed(root: &Path, path: &Path) -> Result<PathBuf, FenceError> {
    Ok(resolve_target(root, path)?.path().to_path_buf())
}

/// Whether [`check_allowed`] would succeed. Never panics; `false` for
/// a missing root, an escaping path, or any fence rejection.
pub fn is_allowed(root: &Path, path: &Path) -> bool {
    check_allowed(root, path).is_ok()
}

/// Heuristic binary sniff: `true` when a NUL byte appears in the first
/// 8192 bytes (the conventional git-style sample window).
///
/// This is a sniff, not a proof — UTF-16 text (full of NULs) reads as
/// binary, and a binary format without early NULs reads as text. Empty
/// input is not binary.
pub fn looks_binary(bytes: &[u8]) -> bool {
    bytes.iter().take(8192).any(|&b| b == 0)
}

/// Read a fenced file as text: fence first, then a size cap of
/// `max_bytes`, then **strict** UTF-8 decoding.
///
/// * Missing file → [`FenceError::Io`] (not an empty string).
/// * Directory / non-regular file → [`FenceError::NotRegularFile`].
/// * Larger than `max_bytes` → [`FenceError::TooLarge`]; the cap is
///   enforced while reading (at most `max_bytes + 1` bytes are pulled
///   from the file), so a file grown after the metadata check fails
///   the same way.
/// * Invalid UTF-8 → [`FenceError::NotUtf8`]. Decoding is deliberately
///   strict, not lossy: replacement characters would silently corrupt
///   content. Callers that need lossy text can gate on
///   [`looks_binary`] and decode bytes themselves, or read the checked
///   path from [`check_allowed`] directly.
pub fn read_text_allowed(root: &Path, path: &Path, max_bytes: u64) -> Result<String, FenceError> {
    let target = resolve_target(root, path)?;
    let fresh = target.recheck()?;
    let meta = fs::symlink_metadata(fresh.path()).map_err(FenceError::Io)?;
    if !meta.is_file() {
        return Err(FenceError::NotRegularFile);
    }
    if meta.len() > max_bytes {
        return Err(FenceError::TooLarge {
            bytes: meta.len(),
            max_bytes,
        });
    }
    let file = fs::File::open(fresh.path()).map_err(FenceError::Io)?;
    let mut bytes = Vec::new();
    file.take(max_bytes.saturating_add(1))
        .read_to_end(&mut bytes)
        .map_err(FenceError::Io)?;
    if bytes.len() as u64 > max_bytes {
        return Err(FenceError::TooLarge {
            bytes: bytes.len() as u64,
            max_bytes,
        });
    }
    String::from_utf8(bytes).map_err(|_| FenceError::NotUtf8)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    struct TempRoot {
        dir: PathBuf,
    }

    impl TempRoot {
        fn new(tag: &str) -> Self {
            let dir = std::env::temp_dir().join(format!(
                "redchats-file-system-test-{}-{tag}",
                std::process::id()
            ));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            Self { dir }
        }
        fn root(&self) -> &Path {
            &self.dir
        }
        fn write(&self, rel: &str, contents: &[u8]) -> PathBuf {
            let path = self.dir.join(rel);
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent).unwrap();
            }
            fs::write(&path, contents).unwrap();
            path
        }
    }

    impl Drop for TempRoot {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.dir);
        }
    }

    #[test]
    fn inside_relative_and_absolute_paths_are_allowed() {
        let root = TempRoot::new("inside");
        root.write("src/main.rs", b"fn main() {}\n");
        let checked = check_allowed(root.root(), Path::new("src/main.rs")).unwrap();
        assert!(checked.ends_with("src/main.rs"));
        assert!(is_allowed(root.root(), Path::new("src/main.rs")));
        assert!(is_allowed(root.root(), Path::new("not/yet/created.rs")));

        let absolute = root.root().join("src/main.rs");
        let checked_abs = check_allowed(root.root(), &absolute).unwrap();
        assert!(checked_abs.ends_with("src/main.rs"));
        assert!(is_allowed(root.root(), &absolute));
    }

    #[test]
    fn dot_dot_escapes_are_rejected() {
        let root = TempRoot::new("escapes");
        for rel in ["../outside.rs", "a/../../outside.rs"] {
            let err = check_allowed(root.root(), Path::new(rel)).unwrap_err();
            assert!(
                matches!(err, FenceError::Fence(PathError::NonNormalComponent { .. })),
                "{rel}: {err:?}"
            );
            assert!(!is_allowed(root.root(), Path::new(rel)));
        }
    }

    #[test]
    fn absolute_outside_is_rejected_as_outside_root() {
        let root = TempRoot::new("abs-outside");
        let outside = TempRoot::new("abs-outside-target");
        let outside_file = outside.write("evil.rs", b"x");
        let err = check_allowed(root.root(), &outside_file).unwrap_err();
        assert!(
            matches!(err, FenceError::OutsideRoot),
            "expected OutsideRoot, got {err:?}"
        );
        assert!(!is_allowed(root.root(), &outside_file));
    }

    #[cfg(unix)]
    #[test]
    fn symlink_escape_is_rejected() {
        let root = TempRoot::new("symlink-escape");
        let outside = TempRoot::new("symlink-escape-target");
        outside.write("evil.rs", b"x");
        std::os::unix::fs::symlink(outside.root(), root.root().join("link")).unwrap();

        assert!(!is_allowed(root.root(), Path::new("link/evil.rs")));
        let err = check_allowed(root.root(), Path::new("link/evil.rs")).unwrap_err();
        assert!(
            matches!(err, FenceError::Fence(PathError::SymlinkComponent { .. })),
            "expected symlink rejection, got {err:?}"
        );
    }

    #[test]
    fn code_core_lexical_rules_apply_excluded_names_rejected() {
        // Delegation note: code-core rejects `.env` even inside root.
        let root = TempRoot::new("lexical");
        assert!(!is_allowed(root.root(), Path::new(".env")));
        assert!(matches!(
            check_allowed(root.root(), Path::new(".env")).unwrap_err(),
            FenceError::Fence(PathError::ExcludedName { .. })
        ));
    }

    #[test]
    fn read_text_enforces_size_cap() {
        let root = TempRoot::new("size-cap");
        root.write("data.txt", b"12345678901"); // 11 bytes
        let err = read_text_allowed(root.root(), Path::new("data.txt"), 10).unwrap_err();
        assert!(
            matches!(
                err,
                FenceError::TooLarge {
                    bytes: 11,
                    max_bytes: 10
                }
            ),
            "got {err:?}"
        );
        // Exactly at the cap is fine.
        assert_eq!(
            read_text_allowed(root.root(), Path::new("data.txt"), 11).unwrap(),
            "12345678901"
        );
    }

    #[test]
    fn read_text_is_strict_utf8_and_reports_missing_and_directories() {
        let root = TempRoot::new("utf8");
        root.write("bin.dat", &[0xff, 0xfe, 0x00]);
        assert!(matches!(
            read_text_allowed(root.root(), Path::new("bin.dat"), 1024).unwrap_err(),
            FenceError::NotUtf8
        ));

        assert!(
            read_text_allowed(root.root(), Path::new("missing.txt"), 1024).is_err(),
            "missing file must be an error, not empty text"
        );

        root.write("dir/file.txt", b"x");
        assert!(matches!(
            read_text_allowed(root.root(), Path::new("dir"), 1024).unwrap_err(),
            FenceError::NotRegularFile
        ));
    }

    #[test]
    fn looks_binary_sniffs_nul_bytes() {
        assert!(looks_binary(b"hello\0world"));
        assert!(looks_binary(&[0xff, 0x00]));
        assert!(!looks_binary(b"plain text\nwith lines\r\n"));
        assert!(!looks_binary(b""));
        assert!(!looks_binary("héllo".as_bytes()));
    }
}
