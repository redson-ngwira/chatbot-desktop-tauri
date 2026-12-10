//! Immediate directory children for the workspace Files pane.

use std::path::Path;

use redchats_agent_core::tools::handlers::ToolHandlers;
use serde::Serialize;

use super::{FileEntry, FileKind, MAX_LIST_FILES, slash};

#[derive(Serialize)]
pub struct DirectoryPage {
    pub entries: Vec<FileEntry>,
    pub truncated: bool,
}

pub(super) fn list_directory(root: &Path, path: Option<&str>) -> Result<DirectoryPage, String> {
    let handlers = ToolHandlers::new(root.to_path_buf()).map_err(|error| error.to_string())?;
    let listing = handlers.list_directory(path, MAX_LIST_FILES).map_err(|error| error.to_string())?;
    let entries = listing.entries.into_iter().map(|entry| FileEntry {
        path: slash(&entry.path),
        kind: if entry.directory { FileKind::Directory } else { FileKind::File },
        size_bytes: None,
    }).collect();
    Ok(DirectoryPage { entries, truncated: listing.truncated })
}
