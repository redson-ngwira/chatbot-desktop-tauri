//! Local secret store.
//!
//! [`SecretStore`] is the common interface; [`MemoryKeyring`] keeps
//! secrets in a process-local `HashMap`, and [`FileKeyring`] persists
//! them as a JSON object in a single file. The file backend is a
//! convenience for local development/small deployments, not an OS
//! keychain replacement: values in the file are stored as plain JSON
//! text (protected on Unix by `0600` permissions), so callers needing
//! at-rest encryption should plug in a different backend.
//!
//! Secret values are credentials: never log them. The `Debug` output
//! of both backends therefore omits stored values.

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

/// Errors returned by a [`SecretStore`].
#[derive(Debug, thiserror::Error)]
pub enum KeyringError {
    /// A key was empty or contained a path separator or control
    /// character. The payload is the reason, never the key itself.
    #[error("invalid key: {0}")]
    InvalidKey(String),
    /// Reading or writing the backing file failed.
    #[error("keyring file I/O error: {0}")]
    Io(#[from] std::io::Error),
    /// The backing file did not contain a JSON map of strings.
    #[error("corrupt keyring data: {0}")]
    Corrupt(#[from] serde_json::Error),
}

/// Validate a store key: non-empty, no path separators (`/` or `\`),
/// no control characters, and not the path components `.` / `..`.
///
/// # Errors
///
/// Returns [`KeyringError::InvalidKey`] with a reason when invalid.
pub fn validate_key(key: &str) -> Result<(), KeyringError> {
    if key.is_empty() {
        return Err(KeyringError::InvalidKey("key is empty".to_string()));
    }
    if key == "." || key == ".." {
        return Err(KeyringError::InvalidKey(
            "key is a path component".to_string(),
        ));
    }
    if key.contains(['/', '\\']) {
        return Err(KeyringError::InvalidKey(
            "key contains a path separator".to_string(),
        ));
    }
    if key.chars().any(char::is_control) {
        return Err(KeyringError::InvalidKey(
            "key contains a control character".to_string(),
        ));
    }
    Ok(())
}

/// A local secret store keyed by validated string keys.
pub trait SecretStore {
    /// Return the value stored under `key`, or `None` if absent
    /// (including when `key` is invalid).
    fn get(&self, key: &str) -> Option<String>;

    /// Store `value` under `key`, replacing any previous value.
    ///
    /// # Errors
    ///
    /// Returns [`KeyringError::InvalidKey`] for an invalid key, or a
    /// backend error (for [`FileKeyring`], an I/O error after which
    /// the in-memory state is rolled back).
    fn set(&mut self, key: &str, value: &str) -> Result<(), KeyringError>;

    /// Remove `key`. Returns `true` if a value was present and removed.
    fn delete(&mut self, key: &str) -> bool;
}

/// In-memory [`SecretStore`] backed by a `HashMap`.
pub struct MemoryKeyring {
    map: HashMap<String, String>,
}

impl Default for MemoryKeyring {
    fn default() -> Self {
        Self::new()
    }
}

impl std::fmt::Debug for MemoryKeyring {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("MemoryKeyring")
            .field("entries", &self.map.len())
            .finish()
    }
}

impl MemoryKeyring {
    /// Create an empty in-memory keyring.
    pub fn new() -> Self {
        Self {
            map: HashMap::new(),
        }
    }

    /// Number of stored entries.
    pub fn len(&self) -> usize {
        self.map.len()
    }

    /// Whether the store is empty.
    pub fn is_empty(&self) -> bool {
        self.map.is_empty()
    }
}

impl SecretStore for MemoryKeyring {
    fn get(&self, key: &str) -> Option<String> {
        self.map.get(key).cloned()
    }

    fn set(&mut self, key: &str, value: &str) -> Result<(), KeyringError> {
        validate_key(key)?;
        self.map.insert(key.to_string(), value.to_string());
        Ok(())
    }

    fn delete(&mut self, key: &str) -> bool {
        self.map.remove(key).is_some()
    }
}

/// JSON-file [`SecretStore`].
///
/// The file holds a JSON object mapping keys to values. [`load`][Self::load]
/// treats a missing file as an empty store and a corrupt file as an
/// error. `set`/`delete` update the in-memory map and persist through
/// the same path as [`save`][Self::save]: the parent directory is
/// created if needed, and the file is written first and then, on Unix,
/// permission-tightened to `0600`.
pub struct FileKeyring {
    path: PathBuf,
    map: BTreeMap<String, String>,
}

impl std::fmt::Debug for FileKeyring {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("FileKeyring")
            .field("path", &self.path)
            .field("entries", &self.map.len())
            .finish()
    }
}

impl FileKeyring {
    /// Create an empty store bound to `path` without reading it.
    ///
    /// Use [`load`][Self::load] to open an existing file; a store made
    /// with `new` will overwrite `path` on the next save.
    pub fn new(path: impl Into<PathBuf>) -> Self {
        Self {
            path: path.into(),
            map: BTreeMap::new(),
        }
    }

    /// Load the store at `path`.
    ///
    /// A missing file yields an empty store. A file that is not a JSON
    /// object of string values, or that contains an invalid key,
    /// yields [`KeyringError::Corrupt`]/[`KeyringError::InvalidKey`].
    ///
    /// # Errors
    ///
    /// Propagates I/O errors other than "not found", JSON parse errors
    /// as [`KeyringError::Corrupt`], and invalid stored keys as
    /// [`KeyringError::InvalidKey`].
    pub fn load(path: impl Into<PathBuf>) -> Result<Self, KeyringError> {
        let path = path.into();
        let map = match std::fs::read_to_string(&path) {
            Ok(contents) => {
                // `Deserialize` via a wrapper keeps the on-disk shape
                // explicit: a plain JSON object of strings.
                let map: BTreeMap<String, String> = serde_json::from_str(&contents)?;
                for key in map.keys() {
                    validate_key(key)?;
                }
                map
            }
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => BTreeMap::new(),
            Err(err) => return Err(KeyringError::Io(err)),
        };
        Ok(Self { path, map })
    }

    /// Alias for [`load`][Self::load].
    ///
    /// # Errors
    ///
    /// Same as [`load`][Self::load].
    pub fn open(path: impl Into<PathBuf>) -> Result<Self, KeyringError> {
        Self::load(path)
    }

    /// Path of the backing file.
    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Number of stored entries.
    pub fn len(&self) -> usize {
        self.map.len()
    }

    /// Whether the store is empty.
    pub fn is_empty(&self) -> bool {
        self.map.is_empty()
    }

    /// Persist the current map to the backing file, creating the
    /// parent directory if needed. On Unix the file's permissions are
    /// set to `0600` after writing; on other platforms this step is a
    /// no-op.
    ///
    /// # Errors
    ///
    /// Returns [`KeyringError::Io`] when creating the parent directory
    /// or writing fails, and [`KeyringError::Corrupt`] if serialization
    /// fails (not expected for a string map).
    pub fn save(&self) -> Result<(), KeyringError> {
        if let Some(parent) = self.path.parent()
            && !parent.as_os_str().is_empty()
        {
            std::fs::create_dir_all(parent)?;
        }
        let json = serde_json::to_string_pretty(&self.map)?;
        std::fs::write(&self.path, json)?;
        // Tighten permissions after the write so the file exists with
        // 0600 even if it was just created with a looser umask.
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&self.path, std::fs::Permissions::from_mode(0o600))?;
        }
        #[cfg(not(unix))]
        {
            // No portable std API for file modes; documented no-op.
        }
        Ok(())
    }
}

impl SecretStore for FileKeyring {
    fn get(&self, key: &str) -> Option<String> {
        self.map.get(key).cloned()
    }

    fn set(&mut self, key: &str, value: &str) -> Result<(), KeyringError> {
        validate_key(key)?;
        let previous = self.map.insert(key.to_string(), value.to_string());
        if let Err(err) = self.save() {
            // Roll back so memory never diverges from disk.
            match previous {
                Some(old) => {
                    self.map.insert(key.to_string(), old);
                }
                None => {
                    self.map.remove(key);
                }
            }
            return Err(err);
        }
        Ok(())
    }

    fn delete(&mut self, key: &str) -> bool {
        let Some(previous) = self.map.remove(key) else {
            return false;
        };
        if self.save().is_err() {
            self.map.insert(key.to_string(), previous);
            return false;
        }
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static COUNTER: AtomicU64 = AtomicU64::new(0);

    fn temp_path(label: &str) -> PathBuf {
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        std::env::temp_dir().join(format!(
            "redchats-keyring-test-{}-{label}-{n}.json",
            std::process::id()
        ))
    }

    fn cleanup(path: &Path) {
        let _ = std::fs::remove_file(path);
        if let Some(parent) = path.parent() {
            let _ = std::fs::remove_dir(parent);
        }
    }

    #[test]
    fn memory_keyring_crud() {
        let mut store = MemoryKeyring::new();
        assert_eq!(store.get("token"), None);
        assert!(store.is_empty());

        store.set("token", "v1").expect("set");
        assert_eq!(store.get("token").as_deref(), Some("v1"));
        assert_eq!(store.len(), 1);

        store.set("token", "v2").expect("overwrite");
        assert_eq!(store.get("token").as_deref(), Some("v2"));

        assert!(!store.delete("missing"));
        assert!(store.delete("token"));
        assert_eq!(store.get("token"), None);
        assert!(store.is_empty());
    }

    #[test]
    fn key_validation_rejects_bad_keys() {
        let mut store = MemoryKeyring::new();
        for bad in ["", "a/b", "a\\b", "/abs", "a\u{1}b", "a\u{7f}b", ".", ".."] {
            assert!(
                matches!(store.set(bad, "v"), Err(KeyringError::InvalidKey(_))),
                "key {bad:?} must be rejected"
            );
            assert_eq!(store.get(bad), None);
            assert!(!store.delete(bad));
        }
        assert!(store.is_empty());
        store.set("normal-key_1.txt", "v").expect("valid key");
        assert_eq!(store.get("normal-key_1.txt").as_deref(), Some("v"));
    }

    #[test]
    fn file_roundtrip_persists_across_reopen() {
        let path = temp_path("roundtrip");
        cleanup(&path);
        {
            let mut store = FileKeyring::load(&path).expect("missing file loads empty");
            assert!(store.is_empty());
            store.set("api-token", "s3cret").expect("set");
            store.set("other", "value").expect("set");
            store.save().expect("explicit save");
        }
        {
            let store = FileKeyring::load(&path).expect("reopen");
            assert_eq!(store.get("api-token").as_deref(), Some("s3cret"));
            assert_eq!(store.get("other").as_deref(), Some("value"));
            assert_eq!(store.len(), 2);
        }
        cleanup(&path);
    }

    #[test]
    fn file_delete_persists() {
        let path = temp_path("delete");
        cleanup(&path);
        {
            let mut store = FileKeyring::new(&path);
            store.set("a", "1").expect("set");
            assert!(store.delete("a"));
            assert!(!store.delete("a"));
        }
        let store = FileKeyring::load(&path).expect("reopen");
        assert_eq!(store.get("a"), None);
        cleanup(&path);
    }

    #[test]
    fn corrupt_file_is_typed_err() {
        let path = temp_path("corrupt");
        cleanup(&path);
        std::fs::write(&path, "not json {").expect("write corrupt fixture");
        assert!(matches!(
            FileKeyring::load(&path),
            Err(KeyringError::Corrupt(_))
        ));
        // Wrong JSON shape is corrupt too.
        std::fs::write(&path, "[1,2,3]").expect("write corrupt fixture");
        assert!(matches!(
            FileKeyring::load(&path),
            Err(KeyringError::Corrupt(_))
        ));
        cleanup(&path);
    }

    #[test]
    fn invalid_key_in_file_is_err() {
        let path = temp_path("badkey");
        cleanup(&path);
        std::fs::write(&path, r#"{"a/b":"v"}"#).expect("write fixture");
        assert!(matches!(
            FileKeyring::load(&path),
            Err(KeyringError::InvalidKey(_))
        ));
        cleanup(&path);
    }

    #[test]
    fn save_creates_parent_dirs() {
        let base = temp_path("nested");
        cleanup(&base);
        let path = base
            .parent()
            .expect("parent")
            .join(format!("nested-{}", std::process::id()))
            .join("deep")
            .join("store.json");
        let _ = std::fs::remove_dir_all(path.parent().expect("deep parent"));
        {
            let mut store = FileKeyring::new(&path);
            store.set("k", "v").expect("set creates parents");
        }
        assert!(path.exists());
        let store = FileKeyring::load(&path).expect("reopen");
        assert_eq!(store.get("k").as_deref(), Some("v"));
        let _ = std::fs::remove_dir_all(path.parent().expect("deep").parent().expect("base"));
    }

    #[cfg(unix)]
    #[test]
    fn file_permissions_are_0600_on_unix() {
        use std::os::unix::fs::PermissionsExt;
        let path = temp_path("perms");
        cleanup(&path);
        let mut store = FileKeyring::new(&path);
        store.set("k", "v").expect("set");
        let mode = std::fs::metadata(&path)
            .expect("metadata")
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o600);
        cleanup(&path);
    }
}
