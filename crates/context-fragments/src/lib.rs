//! Context fragments: repo maps, line-range snippets, and attachment
//! references.
//!
//! [`fragments`] provides [`RepoMap`] (a deterministic inventory of a
//! tree's text files) and [`fragments::snippet`] (addressed line ranges).
//! [`attachments`] provides [`AttachmentRef`] with an extension-guessed
//! media kind. The walker is local to [`fragments`] — no dependency on
//! `redchats-file-search`.

pub mod attachments;
pub mod fragments;

pub use attachments::{AttachmentRef, attachment_ref, media_kind_for_path};
pub use fragments::{
    ContextError, FileEntry, Fragment, MAX_PROMPT_TEXT_CHARS, MAX_TEXT_FILE_BYTES, RepoMap, Result,
    snippet,
};
