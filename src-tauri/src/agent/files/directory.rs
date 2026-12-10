//! Immediate directory children for the workspace Files pane.

use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;

use super::{FileEntry, FileKind, MAX_LIST_FILES, slash, validate_root_dir};

#[derive(Serialize)]
pub struct DirectoryPage {
    pub entries: Vec<FileEntry>,
    pub truncated: bool,
}

pub(super) fn list_directory(root: &Path, path: Option<&str>) -> Result<DirectoryPage, String> {
    let root = validate_root_dir(root)?;
    let relative = path.filter(|path| !path.is_empty()).map_or_else(PathBuf::new, PathBuf::from);
    let directory = if relative.as_os_str().is_empty() {
        root.clone()
    } else {
        let target = redchats_code_core::resolve(&root, &relative).map_err(|error| error.to_string())?;
        target.recheck().map_err(|error| error.to_string())?.path().to_path_buf()
    };
    let children = fs::read_dir(directory).map_err(|error| format!("Could not read folder: {error}"))?;
    let mut entries = Vec::new();
    let mut truncated = false;
    for child in children {
        let child = child.map_err(|error| format!("Could not read folder entry: {error}"))?;
        let name = child.file_name();
        let Some(label) = name.to_str() else { continue };
        if label.starts_with('.') {
            continue;
        }
        let Ok(kind) = child.file_type() else { continue };
        let kind = if kind.is_dir() {
            if matches!(label, "target" | "node_modules") {
                continue;
            }
            FileKind::Directory
        } else if kind.is_file() {
            FileKind::File
        } else {
            continue;
        };
        let path = relative.join(name);
        if redchats_code_core::resolve(&root, &path).is_err() {
            continue;
        }
        if entries.len() == MAX_LIST_FILES {
            truncated = true;
            break;
        }
        entries.push(FileEntry { path: slash(&path), kind, size_bytes: None });
    }
    entries.sort_unstable_by(|a, b| {
        let directory_first = |entry: &FileEntry| entry.kind != FileKind::Directory;
        directory_first(a).cmp(&directory_first(b)).then_with(|| a.path.cmp(&b.path))
    });
    Ok(DirectoryPage { entries, truncated })
}
