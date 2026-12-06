//! Leaf DTOs only (RP-B3): `FileEntry`, `FileKind`, `ChangeView`.
//!
//! Deliberately absent here, by charter: staged-change/phase types (owned
//! by the future `code-review` crate), store types (host), and
//! transcript/tool DTOs (TS-owned; a Rust copy would manufacture drift).
//! Wire names are camelCase fields / lowercase kinds, pinned by the crate
//! test below; TS twins land with the bridge folder and must match exactly.

use serde::{Deserialize, Serialize};

/// Kind of a [`FileEntry`]. Lowercase wire names (`file`, `directory`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FileKind {
    File,
    Directory,
}

/// One project-relative entry as listed by the files/search surfaces.
///
/// `path` is the project-relative path; `size_bytes` is `None` for
/// directories and when the size is unknown (never invented).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub path: String,
    pub kind: FileKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size_bytes: Option<u64>,
}

/// A journalled before/after pair for one path (review hunk derivation
/// reads `before`/`after`; `None` is a creation/deletion side, rendered
/// as a null old/new text — stored text is never truncated here).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeView {
    pub path: String,
    pub before: Option<String>,
    pub after: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::{ChangeView, FileEntry, FileKind};

    #[test]
    fn serde_names_are_pinned() {
        let entry = FileEntry {
            path: "src/main.rs".to_owned(),
            kind: FileKind::File,
            size_bytes: Some(42),
        };
        assert_eq!(
            serde_json::to_string(&entry).unwrap(),
            r#"{"path":"src/main.rs","kind":"file","sizeBytes":42}"#
        );
        let dir = FileEntry {
            path: "src".to_owned(),
            kind: FileKind::Directory,
            size_bytes: None,
        };
        assert_eq!(
            serde_json::to_string(&dir).unwrap(),
            r#"{"path":"src","kind":"directory"}"#
        );
        let parsed: FileEntry =
            serde_json::from_str(r#"{"path":"a.txt","kind":"file","sizeBytes":3}"#).unwrap();
        assert_eq!(parsed.size_bytes, Some(3));
    }

    #[test]
    fn change_view_null_sides_round_trip() {
        let view = ChangeView {
            path: "a.txt".to_owned(),
            before: None,
            after: Some("new\r\n".to_owned()),
        };
        assert_eq!(
            serde_json::to_string(&view).unwrap(),
            r#"{"path":"a.txt","before":null,"after":"new\r\n"}"#
        );
        let parsed: ChangeView =
            serde_json::from_str(r#"{"path":"a.txt","before":"old","after":null}"#).unwrap();
        assert_eq!(parsed.before.as_deref(), Some("old"));
        assert_eq!(parsed.after, None);
    }
}
