//! Lightweight references to attachment files.
//!
//! An [`AttachmentRef`] carries an opaque caller-chosen `id`, the `path` as
//! given (lossy UTF-8), and a `media_kind` guessed purely from the path
//! extension: `"image"`, `"text"`, or `"other"` (see [`media_kind_for_path`]
//! for the exact extension table). No file contents are read.

use std::path::Path;

use serde::{Deserialize, Serialize};

/// Extensions classified as images.
const IMAGE_EXTENSIONS: [&str; 9] = [
    "png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "svg", "avif",
];

/// Extensions classified as text.
const TEXT_EXTENSIONS: [&str; 22] = [
    "txt", "md", "markdown", "rs", "py", "js", "jsx", "ts", "tsx", "json", "toml", "yaml", "yml",
    "xml", "html", "htm", "css", "csv", "log", "sh", "c", "h",
];

/// Guess the media kind of `path` from its extension (case-insensitive):
/// `"image"` for [`IMAGE_EXTENSIONS`], `"text"` for [`TEXT_EXTENSIONS`],
/// `"other"` for everything else, including files with no extension.
#[must_use]
pub fn media_kind_for_path(path: impl AsRef<Path>) -> String {
    let extension = path
        .as_ref()
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if IMAGE_EXTENSIONS.contains(&extension.as_str()) {
        "image".to_string()
    } else if TEXT_EXTENSIONS.contains(&extension.as_str()) {
        "text".to_string()
    } else {
        "other".to_string()
    }
}

/// A reference to an attachment file, with its guessed media kind.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct AttachmentRef {
    pub id: String,
    pub path: String,
    /// `"image"`, `"text"`, or `"other"` — see [`media_kind_for_path`].
    pub media_kind: String,
}

impl AttachmentRef {
    /// Create a reference, guessing `media_kind` from `path`.
    pub fn new(id: impl Into<String>, path: impl AsRef<Path>) -> Self {
        let path_ref = path.as_ref();
        Self {
            id: id.into(),
            media_kind: media_kind_for_path(path_ref),
            path: path_ref.to_string_lossy().into_owned(),
        }
    }
}

/// Build an [`AttachmentRef`], guessing `media_kind` from `path`.
#[must_use]
pub fn attachment_ref(id: impl Into<String>, path: impl AsRef<Path>) -> AttachmentRef {
    AttachmentRef::new(id, path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guesses_image_extensions_case_insensitively() {
        assert_eq!(media_kind_for_path("photo.PNG"), "image");
        assert_eq!(media_kind_for_path("a/b/icon.svg"), "image");
        assert_eq!(media_kind_for_path("scan.Jpeg"), "image");
    }

    #[test]
    fn guesses_text_extensions() {
        assert_eq!(media_kind_for_path("notes.md"), "text");
        assert_eq!(media_kind_for_path("src/main.rs"), "text");
        assert_eq!(media_kind_for_path("data.JSON"), "text");
    }

    #[test]
    fn everything_else_is_other() {
        assert_eq!(media_kind_for_path("archive.zip"), "other");
        assert_eq!(media_kind_for_path("Makefile"), "other");
        assert_eq!(media_kind_for_path("blob"), "other");
    }

    #[test]
    fn attachment_ref_populates_fields() {
        let r = attachment_ref("att-1", "images/cat.png");
        assert_eq!(r.id, "att-1");
        assert_eq!(r.path, "images/cat.png");
        assert_eq!(r.media_kind, "image");
    }
}
