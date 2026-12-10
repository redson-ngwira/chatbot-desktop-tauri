//! File-backed attachment blobs with content-derived ids.
//!
//! [`AttachmentStore::put`] writes `<dir>/<id>.<ext>` where `id` is
//! the first 16 hex chars of the SHA-256 of the bytes, so putting the
//! same content (with the same extension) twice is idempotent: same
//! id, same file, overwritten with identical bytes. Both id and ext
//! are validated before any filesystem access (path-traversal guard).

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// Maximum accepted extension length (after lowercasing).
const MAX_EXT_LEN: usize = 8;
/// Hex chars of the SHA-256 prefix used as the content id.
const ID_HEX_LEN: usize = 16;

/// Reference to a stored attachment blob.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AttachmentRef {
    /// Content-derived id: first 16 hex chars of the SHA-256 digest.
    pub id: String,
    /// Path relative to the store directory: `<id>.<ext>`.
    pub rel_path: String,
    /// Blob length in bytes.
    pub size: u64,
    /// Normalized (lowercase) extension, without a leading dot.
    pub ext: String,
}

/// Failures from [`AttachmentStore`] operations.
#[derive(Debug, thiserror::Error)]
pub enum AttachmentError {
    #[error("invalid attachment id `{id}`: must be non-empty ASCII alphanumeric")]
    InvalidId { id: String },
    #[error("invalid extension `{ext}`: must be lowercase alphanumeric, at most {max} chars")]
    InvalidExt { ext: String, max: usize },
    #[error("attachment `{id}.{ext}` not found in store")]
    NotFound { id: String, ext: String },
    #[error("failed to access attachment store at {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
}

pub type Result<T> = std::result::Result<T, AttachmentError>;

/// Id-validation guard: generated ids are lowercase hex, and lookups
/// accept only non-empty ASCII alphanumeric ids — no separators, dots,
/// or parent references can reach the filesystem.
fn validate_id(id: &str) -> Result<()> {
    if id.is_empty() || !id.chars().all(|ch| ch.is_ascii_alphanumeric()) {
        return Err(AttachmentError::InvalidId { id: id.to_owned() });
    }
    Ok(())
}

/// Normalize an extension to lowercase and validate it: non-empty,
/// ASCII alphanumeric, at most [`MAX_EXT_LEN`] chars. `"PNG"` becomes
/// `"png"`; `"../png"`, `".png"`, `""`, and over-long values fail.
fn normalize_ext(ext: &str) -> Result<String> {
    let normalized = ext.trim().to_lowercase();
    let valid = !normalized.is_empty()
        && normalized.len() <= MAX_EXT_LEN
        && normalized.chars().all(|ch| ch.is_ascii_alphanumeric());
    if valid {
        Ok(normalized)
    } else {
        Err(AttachmentError::InvalidExt {
            ext: ext.to_owned(),
            max: MAX_EXT_LEN,
        })
    }
}

/// Content-derived id: first [`ID_HEX_LEN`] hex chars of SHA-256.
pub fn content_id(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut id = String::with_capacity(ID_HEX_LEN);
    for byte in digest.iter().take(ID_HEX_LEN / 2) {
        id.push(HEX[(byte >> 4) as usize] as char);
        id.push(HEX[(byte & 0x0f) as usize] as char);
    }
    id
}

/// File-backed blob store rooted at one directory.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AttachmentStore {
    dir: PathBuf,
}

impl AttachmentStore {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self { dir: dir.into() }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    /// Validated `<dir>/<id>.<ext>` path for a lookup.
    pub fn path_for(&self, id: &str, ext: &str) -> Result<PathBuf> {
        validate_id(id)?;
        let ext = normalize_ext(ext)?;
        Ok(self.dir.join(format!("{id}.{ext}")))
    }

    /// Store `bytes` under their content-derived id. Idempotent for
    /// identical `(bytes, ext)`: the same file is rewritten with the
    /// same bytes. The same bytes under a different ext share the id
    /// but live in a distinct `<id>.<ext>` file.
    pub fn put(&self, bytes: &[u8], ext: &str) -> Result<AttachmentRef> {
        let ext = normalize_ext(ext)?;
        let id = content_id(bytes);
        std::fs::create_dir_all(&self.dir).map_err(|source| AttachmentError::Io {
            path: self.dir.clone(),
            source,
        })?;
        let rel_path = format!("{id}.{ext}");
        let path = self.dir.join(&rel_path);
        std::fs::write(&path, bytes).map_err(|source| AttachmentError::Io {
            path: path.clone(),
            source,
        })?;
        Ok(AttachmentRef {
            id,
            rel_path,
            size: u64::try_from(bytes.len()).unwrap_or(u64::MAX),
            ext,
        })
    }

    /// Read back a stored blob. Missing blobs are
    /// [`AttachmentError::NotFound`].
    pub fn get(&self, id: &str, ext: &str) -> Result<Vec<u8>> {
        let ext = normalize_ext(ext)?;
        let path = self.path_for(id, &ext)?;
        std::fs::read(&path).map_err(|source| {
            if source.kind() == std::io::ErrorKind::NotFound {
                AttachmentError::NotFound {
                    id: id.to_owned(),
                    ext,
                }
            } else {
                AttachmentError::Io { path, source }
            }
        })
    }

    /// Read back the blob named by an [`AttachmentRef`].
    pub fn get_ref(&self, attachment: &AttachmentRef) -> Result<Vec<u8>> {
        self.get(&attachment.id, &attachment.ext)
    }

    /// Whether the blob exists. Invalid ids/exts are errors, not
    /// `false`.
    pub fn exists(&self, id: &str, ext: &str) -> Result<bool> {
        let path = self.path_for(id, ext)?;
        path.try_exists().map_err(|source| AttachmentError::Io {
            path: path.clone(),
            source,
        })
    }

    pub fn exists_ref(&self, attachment: &AttachmentRef) -> Result<bool> {
        self.exists(&attachment.id, &attachment.ext)
    }

    /// Delete the blob. Returns `true` when a file was removed,
    /// `false` when it was already absent.
    pub fn delete(&self, id: &str, ext: &str) -> Result<bool> {
        let path = self.path_for(id, ext)?;
        match std::fs::remove_file(&path) {
            Ok(()) => Ok(true),
            Err(source) if source.kind() == std::io::ErrorKind::NotFound => Ok(false),
            Err(source) => Err(AttachmentError::Io { path, source }),
        }
    }

    pub fn delete_ref(&self, attachment: &AttachmentRef) -> Result<bool> {
        self.delete(&attachment.id, &attachment.ext)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(test: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-attachment-store-{test}-{}-{nanos}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn put_get_roundtrip_and_known_id() {
        let root = temp_dir("roundtrip");
        let store = AttachmentStore::new(root.join("blobs"));

        let reference = store.put(b"hello", "PNG").unwrap();
        // SHA-256("hello") = 2cf24dba5fb0a30e26e83b2ac5b9e29e...;
        // the id is its first 16 hex chars. Ext is lowercased.
        // (digest's trailing bytes are irrelevant; assert the prefix.)
        assert_eq!(&reference.id[..8], "2cf24dba");
        assert_eq!(reference.id.len(), 16);
        assert!(reference.id.chars().all(|c| c.is_ascii_hexdigit()));
        assert_eq!(reference.ext, "png");
        assert_eq!(reference.rel_path, format!("{}.png", reference.id));
        assert_eq!(reference.size, 5);
        assert!(root.join("blobs").join(&reference.rel_path).exists());

        assert_eq!(store.get(&reference.id, "png").unwrap(), b"hello");
        assert_eq!(store.get(&reference.id, "PNG").unwrap(), b"hello");
        assert_eq!(store.get_ref(&reference).unwrap(), b"hello");
        assert!(store.exists(&reference.id, "png").unwrap());
        assert!(store.exists_ref(&reference).unwrap());

        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn put_is_idempotent_for_same_content_and_ext() {
        let root = temp_dir("dedupe");
        let store = AttachmentStore::new(&root);

        let first = store.put(b"same bytes", "txt").unwrap();
        let second = store.put(b"same bytes", "txt").unwrap();
        assert_eq!(first, second);

        // Exactly one file for the two puts.
        let files: Vec<_> = std::fs::read_dir(&root)
            .unwrap()
            .filter_map(|e| e.ok())
            .collect();
        assert_eq!(files.len(), 1);

        // Same bytes, different ext: same id, different file.
        let other_ext = store.put(b"same bytes", "bin").unwrap();
        assert_eq!(other_ext.id, first.id);
        assert_ne!(other_ext.rel_path, first.rel_path);
        assert!(store.exists_ref(&other_ext).unwrap());

        // Different bytes: different id.
        let different = store.put(b"other bytes", "txt").unwrap();
        assert_ne!(different.id, first.id);

        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn traversal_and_bad_inputs_rejected() {
        let root = temp_dir("traversal");
        let store = AttachmentStore::new(&root);

        for bad_id in ["", "../evil", "a/b", "a\\b", "..", "a.b", "a-b"] {
            assert!(
                matches!(
                    store.get(bad_id, "png"),
                    Err(AttachmentError::InvalidId { .. })
                ),
                "{bad_id:?}"
            );
            assert!(matches!(
                store.exists(bad_id, "png"),
                Err(AttachmentError::InvalidId { .. })
            ));
            assert!(matches!(
                store.delete(bad_id, "png"),
                Err(AttachmentError::InvalidId { .. })
            ));
        }

        for bad_ext in [
            "",
            ".png",
            "../png",
            "p ng",
            "p-ng",
            "toolongext",
            "png/ext",
        ] {
            assert!(
                matches!(
                    store.put(b"x", bad_ext),
                    Err(AttachmentError::InvalidExt { .. })
                ),
                "{bad_ext:?}"
            );
        }
        // An 8-char extension is the longest accepted.
        assert!(store.put(b"x", "12345678").is_ok());
        assert!(matches!(
            store.put(b"x", "123456789"),
            Err(AttachmentError::InvalidExt { .. })
        ));

        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn delete_and_missing() {
        let root = temp_dir("delete");
        let store = AttachmentStore::new(&root);
        let reference = store.put(b"bye", "txt").unwrap();

        assert!(store.delete(&reference.id, "txt").unwrap());
        assert!(!store.exists_ref(&reference).unwrap());
        // Second delete reports "already absent", not an error.
        assert!(!store.delete(&reference.id, "txt").unwrap());
        assert!(matches!(
            store.get(&reference.id, "txt"),
            Err(AttachmentError::NotFound { .. })
        ));
        // A well-formed but never-stored id is NotFound on get.
        assert!(matches!(
            store.get("0123456789abcdef", "txt"),
            Err(AttachmentError::NotFound { .. })
        ));

        std::fs::remove_dir_all(&root).ok();
    }
}
