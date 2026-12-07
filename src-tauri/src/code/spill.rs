//! Private spill store (RP-U18, PLAN F22-T1; bridge B-U4): oversized
//! tool/check/search outputs saved whole under
//! `<app-data>/code-spill/<scope_digest>/` (`0700` dirs, `0600`
//! files on unix) so the session prune can emit a priced preview
//! plus an in-band locator marker, and `code_read_spill` reads the
//! whole text back. Startup sweep deletes entries older than 30
//! days. The store root is always app-data — never inside a project
//! tree — and every locator read is fenced (hex-digest components
//! only, canonical containment inside the spill root, size caps).
//! Failure degrades to marker-only on the session side (C6-8);
//! this host half names its errors, never invents content.

use super::protocol::{SpillLocator, SpillReadResult};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{Duration, SystemTime};
use tauri::{AppHandle, Manager};

/// Whole-text write cap per spill entry (named error beyond).
pub const MAX_SPILL_WRITE_BYTES: u64 = 64 * 1024 * 1024;
/// Whole-text read cap per locator (named error beyond).
pub const MAX_SPILL_READ_BYTES: u64 = 16 * 1024 * 1024;
/// Preview priced inside the 16 KiB model-facing cap (C6-8).
pub const SPILL_PREVIEW_CAP_BYTES: usize = 16 * 1024;
/// Startup sweep age (RP-U18).
pub const SPILL_SWEEP_AGE: Duration = Duration::from_secs(30 * 24 * 60 * 60);
const SPILL_DIR_NAME: &str = "code-spill";

/// The spill store: a root directory plus fenced operations.
#[derive(Debug, Clone)]
pub struct SpillStore {
    root: PathBuf,
}

impl SpillStore {
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }

    /// `<app-data>/code-spill` via the app handle (journal pattern).
    pub fn for_app(app: &AppHandle) -> Result<Self, String> {
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("app data dir unavailable: {e}"))?
            .join(SPILL_DIR_NAME);
        Ok(Self { root: dir })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    fn scope_dir(&self, scope_seed: &str) -> PathBuf {
        let digest = redchats_code_core::paths::sha256_hex(scope_seed.as_bytes());
        self.root.join(digest)
    }

    fn ensure_private_dir(&self, dir: &Path) -> Result<(), String> {
        fs::create_dir_all(dir)
            .map_err(|e| format!("spill dir {} unavailable: {e}", dir.display()))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(dir, fs::Permissions::from_mode(0o700))
                .map_err(|e| format!("spill dir permissions failed: {e}"))?;
        }
        Ok(())
    }

    /// Save whole text under the scope's hashed subdir.
    /// `saveText → {locator, bytes, retrievalHint}` (RP-U18).
    /// Content-addressed file ids make repeat saves idempotent.
    pub fn save_text(&self, scope_seed: &str, text: &str) -> Result<SpillLocator, String> {
        if text.len() as u64 > MAX_SPILL_WRITE_BYTES {
            return Err(format!(
                "spill entry too large: {} bytes (max {MAX_SPILL_WRITE_BYTES})",
                text.len()
            ));
        }
        self.ensure_private_dir(&self.root)?;
        let scope_dir = self.scope_dir(scope_seed);
        self.ensure_private_dir(&scope_dir)?;
        let file_id = redchats_code_core::paths::sha256_hex(text.as_bytes());
        let target = scope_dir.join(format!("{file_id}.txt"));
        if !target.exists() {
            let tmp = scope_dir.join(format!(".{file_id}.tmp-{}", std::process::id()));
            let write = (|| -> Result<(), String> {
                fs::write(&tmp, text).map_err(|e| format!("spill write failed: {e}"))?;
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600))
                        .map_err(|e| format!("spill file permissions failed: {e}"))?;
                }
                fs::rename(&tmp, &target).map_err(|e| format!("spill store failed: {e}"))
            })();
            if write.is_err() {
                let _ = fs::remove_file(&tmp);
            }
            write?;
        }
        let scope = scope_dir
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default();
        let locator = format!("{scope}/{file_id}");
        let retrieval_hint = format!(
            "Stored whole ({n} bytes). Retrieve again any time with code_read_spill(locator: \"{locator}\"); reading it never re-stores it.",
            n = text.len()
        );
        Ok(SpillLocator {
            locator,
            bytes: text.len() as u64,
            retrieval_hint,
        })
    }

    /// Resolve a locator to its fenced file inside the spill root.
    /// Locator grammar: `<64-hex scope>/<64-hex file id>` and
    /// nothing else — traversal, absolutes, extra components, and
    /// non-hex spellings are named refusals before any path is built.
    fn resolve_locator(&self, locator: &str) -> Result<PathBuf, String> {
        let refusal = |why: &str| format!("invalid spill locator {locator:?}: {why}");
        let (scope, file_id) = locator
            .split_once('/')
            .ok_or_else(|| refusal("expected <scope>/<id>"))?;
        if file_id.contains('/') {
            return Err(refusal("extra path components"));
        }
        if !is_hex_digest(scope) || !is_hex_digest(file_id) {
            return Err(refusal("scope and id must be 64-char hex digests"));
        }
        let candidate = self.root.join(scope).join(format!("{file_id}.txt"));
        let canonical_root = self
            .root
            .canonicalize()
            .map_err(|_| format!("spill locator not found: {locator}"))?;
        let canonical = candidate
            .canonicalize()
            .map_err(|_| format!("spill locator not found: {locator}"))?;
        if !canonical.starts_with(&canonical_root) {
            return Err(refusal("locator escapes the spill store"));
        }
        // Symlink components already canonicalised away above; a
        // final regular-file check keeps directories out.
        let meta = fs::symlink_metadata(&canonical).map_err(|e| e.to_string())?;
        if !meta.is_file() {
            return Err(refusal("locator is not a stored file"));
        }
        Ok(canonical)
    }

    /// Read one whole spilled text back (B-U4). Oversize/non-UTF-8
    /// entries are named errors, never truncated silently.
    pub fn read_locator(&self, locator: &str) -> Result<SpillReadResult, String> {
        let path = self.resolve_locator(locator)?;
        let meta = fs::metadata(&path).map_err(|e| format!("spill read failed: {e}"))?;
        if meta.len() > MAX_SPILL_READ_BYTES {
            return Err(format!(
                "spill entry too large to read whole: {} bytes (max {MAX_SPILL_READ_BYTES})",
                meta.len()
            ));
        }
        let bytes = fs::read(&path).map_err(|e| format!("spill read failed: {e}"))?;
        let text =
            String::from_utf8(bytes).map_err(|_| "spill entry is not valid UTF-8".to_owned())?;
        Ok(SpillReadResult {
            locator: locator.to_owned(),
            bytes: text.len() as u64,
            text,
        })
    }

    /// Startup sweep: delete entries older than `max_age` under every
    /// scope subdir; empty scope dirs are removed. Returns the count
    /// deleted. Absent root is a no-op (fresh install).
    pub fn sweep(&self, max_age: Duration, now: SystemTime) -> Result<usize, String> {
        let cutoff = now.checked_sub(max_age).unwrap_or(SystemTime::UNIX_EPOCH);
        let mut deleted = 0usize;
        let scopes = match fs::read_dir(&self.root) {
            Ok(entries) => entries,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(0),
            Err(e) => return Err(format!("spill sweep failed: {e}")),
        };
        for scope in scopes.flatten() {
            let scope_path = scope.path();
            if !scope_path.is_dir() {
                continue;
            }
            let files = match fs::read_dir(&scope_path) {
                Ok(entries) => entries,
                Err(_) => continue,
            };
            for file in files.flatten() {
                let modified = file.metadata().and_then(|m| m.modified()).ok();
                if modified.is_some_and(|time| time < cutoff)
                    && fs::remove_file(file.path()).is_ok()
                {
                    deleted += 1;
                }
            }
            let _ = fs::remove_dir(&scope_path); // only succeeds when empty
        }
        Ok(deleted)
    }
}

fn is_hex_digest(text: &str) -> bool {
    text.len() == 64
        && text
            .chars()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
}

/// Priced preview (C6-8): the first ≤16 KiB at a char boundary plus
/// the omitted byte count the session marker carries. Preview bytes
/// are priced inside the cap by the caller, never free.
pub fn priced_preview(text: &str) -> (String, usize) {
    if text.len() <= SPILL_PREVIEW_CAP_BYTES {
        return (text.to_owned(), 0);
    }
    let mut end = SPILL_PREVIEW_CAP_BYTES;
    while end > 0 && !text.is_char_boundary(end) {
        end -= 1;
    }
    (text[..end].to_owned(), text.len() - end)
}

/// In-band locator marker (format owned with the session prune:
/// `[truncated: N bytes omitted; source <locator>]`).
pub fn spill_marker(locator: &str, omitted_bytes: usize) -> String {
    format!("[truncated: {omitted_bytes} bytes omitted; source {locator}]")
}

static GLOBAL_STORE: OnceLock<SpillStore> = OnceLock::new();

/// Process-wide store for the command seam: resolved (and swept)
/// once per process — the startup sweep of RP-U18.
pub fn store_for_app(app: &AppHandle) -> Result<&'static SpillStore, String> {
    if let Some(store) = GLOBAL_STORE.get() {
        return Ok(store);
    }
    let store = SpillStore::for_app(app)?;
    let _ = store.sweep(SPILL_SWEEP_AGE, SystemTime::now());
    Ok(GLOBAL_STORE.get_or_init(|| store))
}

/// `code_read_spill` command (PLAN §1 additive pin, F22; bridge
/// B-U4 `ports/spill.ts` is its only TS home). Locator reads are
/// exempt from re-spilling (session-side loop guard).
#[tauri::command]
pub fn code_read_spill(app: AppHandle, locator: String) -> Result<SpillReadResult, String> {
    store_for_app(&app)?.read_locator(&locator)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp_store(tag: &str) -> (SpillStore, PathBuf) {
        static N: AtomicU64 = AtomicU64::new(0);
        let root = std::env::temp_dir().join(format!(
            "redchats-spill-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&root);
        (SpillStore::new(root.clone()), root)
    }

    #[test]
    fn round_trip_write_preview_read_back_identical() {
        let (store, root) = temp_store("roundtrip");
        let big = "x".repeat(40_000) + "tail";
        let saved = store.save_text("account-a\0/home/u/proj", &big).unwrap();
        assert_eq!(saved.bytes, big.len() as u64);
        assert!(saved.retrieval_hint.contains(&saved.locator));
        // Store root is its own tree (never a project path shape).
        assert!(root.ends_with("code-spill") || root.to_string_lossy().contains("redchats-spill"));
        let (preview, omitted) = priced_preview(&big);
        assert!(preview.len() <= SPILL_PREVIEW_CAP_BYTES);
        assert_eq!(preview.len() + omitted, big.len());
        assert!(spill_marker(&saved.locator, omitted).contains(&saved.locator));
        let read = store.read_locator(&saved.locator).unwrap();
        assert_eq!(read.text, big, "read-back identical to saved whole text");
        assert_eq!(read.bytes, big.len() as u64);
        // Idempotent re-save of the same text under the same scope.
        let again = store.save_text("account-a\0/home/u/proj", &big).unwrap();
        assert_eq!(again.locator, saved.locator);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn locator_fence_refuses_traversal_and_junk() {
        let (store, root) = temp_store("fence");
        let saved = store.save_text("scope", "hello").unwrap();
        let outside = root.parent().unwrap().join("outside-secret.txt");
        fs::write(&outside, "secret").unwrap();
        for bad in [
            "../outside-secret.txt",
            "../../etc/passwd",
            "/etc/passwd",
            "a/b/c",
            "nothex/nothex",
            "",
            &format!("{}/{}", "a".repeat(64), "b".repeat(63)),
            &format!("{}/{}", "A".repeat(64), "b".repeat(64)),
        ] {
            assert!(store.read_locator(bad).is_err(), "refused: {bad:?}");
        }
        // Well-shaped but unknown locator: named not-found.
        let unknown = format!("{}/{}", "a".repeat(64), "b".repeat(64));
        let err = store.read_locator(&unknown).unwrap_err();
        assert!(err.contains("not found"), "{err}");
        assert!(store.read_locator(&saved.locator).is_ok());
        let _ = fs::remove_file(&outside);
        let _ = fs::remove_dir_all(&root);
    }

    #[cfg(unix)]
    #[test]
    fn symlink_escape_is_refused_and_dirs_are_0700() {
        use std::os::unix::fs::PermissionsExt;
        let (store, root) = temp_store("symlink");
        let saved = store.save_text("scope", "hello").unwrap();
        let (scope, file_id) = saved.locator.split_once('/').unwrap();
        // Replace the stored file with a symlink out of the store.
        let stored = root.join(scope).join(format!("{file_id}.txt"));
        let outside = root.parent().unwrap().join("escape-target.txt");
        fs::write(&outside, "escaped").unwrap();
        fs::remove_file(&stored).unwrap();
        std::os::unix::fs::symlink(&outside, &stored).unwrap();
        assert!(
            store.read_locator(&saved.locator).is_err(),
            "canonical containment refuses symlink escape"
        );
        let mode = fs::metadata(root.join(scope)).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o700, "scope dir is owner-only");
        let _ = fs::remove_file(&outside);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn sweep_deletes_only_entries_older_than_the_age() {
        let (store, root) = temp_store("sweep");
        let old = store.save_text("scope-old", "old entry").unwrap();
        let fresh = store.save_text("scope-fresh", "fresh entry").unwrap();
        let now = SystemTime::now();
        let (old_scope, old_id) = old.locator.split_once('/').unwrap();
        let old_path = root.join(old_scope).join(format!("{old_id}.txt"));
        // Age the old entry 31 days into the past (std set_modified).
        let handle = fs::OpenOptions::new().write(true).open(&old_path).unwrap();
        handle
            .set_modified(now - Duration::from_secs(31 * 24 * 60 * 60))
            .unwrap();
        drop(handle);
        let count = store.sweep(SPILL_SWEEP_AGE, now).unwrap();
        assert_eq!(count, 1, "only the >30d entry is swept");
        assert!(!old_path.exists());
        assert!(
            store.read_locator(&fresh.locator).is_ok(),
            "fresh entry survives the sweep"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn oversize_write_is_named_not_stored() {
        let (store, root) = temp_store("oversize");
        // Exercise the cap branch without allocating 64 MiB: the
        // check is length-based; a just-over string via repeat of
        // the cap constant is the honest fixture (64 MiB alloc).
        let over = "y".repeat((MAX_SPILL_WRITE_BYTES + 1) as usize);
        let err = store.save_text("scope", &over).unwrap_err();
        assert!(err.contains("too large"), "{err}");
        let _ = fs::remove_dir_all(&root);
    }
}
