//! Scoped workspace browsing for model tools and desktop surfaces.

use std::{collections::BTreeMap, fs, path::{Path, PathBuf}, sync::atomic::AtomicBool};

use redchats_code_core::resolve;
use redchats_code_search::{
    IncludeFilter, SearchLimits, SearchMode, SearchOutcome, SearchRequest, find, is_excluded_path,
};

use super::{ToolError, ToolHandlers};

/// One immediate workspace child, with a path relative to the project.
pub struct WorkspaceEntry {
    pub path: PathBuf,
    pub directory: bool,
}

/// A bounded directory listing. A truncated listing is reported as such.
pub struct DirectoryListing {
    pub entries: Vec<WorkspaceEntry>,
    pub truncated: bool,
}

fn directory_scope(root: &Path, requested: Option<&str>) -> Result<(PathBuf, PathBuf), ToolError> {
    let requested = requested.unwrap_or_default();
    if requested.is_empty() || requested == "." {
        return Ok((root.to_path_buf(), PathBuf::new()));
    }
    let relative = PathBuf::from(requested);
    let target = resolve(root, &relative)
        .and_then(|target| target.recheck())
        .map_err(|error| ToolError::InvalidArgs { detail: error.to_string() })?;
    if !target.path().is_dir() {
        return Err(ToolError::InvalidArgs { detail: format!("{requested} is not a folder.") });
    }
    Ok((target.path().to_path_buf(), relative))
}

impl ToolHandlers {
    /// Browse the immediate, permitted children of the given folder.
    pub fn list_directory(&self, requested: Option<&str>, limit: usize) -> Result<DirectoryListing, ToolError> {
        let (directory, relative) = directory_scope(self.root(), requested)?;
        let io = |source| ToolError::Io { path: relative.display().to_string(), source };
        let mut entries = Vec::new();
        let mut truncated = false;
        for child in fs::read_dir(directory).map_err(&io)? {
            let child = child.map_err(&io)?;
            let name = child.file_name();
            if name.to_str().is_none() {
                continue;
            }
            let kind = child.file_type().map_err(&io)?;
            if !kind.is_dir() && !kind.is_file() {
                continue;
            }
            let path = relative.join(name);
            if resolve(self.root(), &path).is_err() {
                continue;
            }
            if entries.len() == limit {
                truncated = true;
                break;
            }
            entries.push(WorkspaceEntry { path, directory: kind.is_dir() });
        }
        entries.sort_unstable_by(|a, b| b.directory.cmp(&a.directory).then_with(|| a.path.cmp(&b.path)));
        Ok(DirectoryListing { entries, truncated })
    }

    /// Search only in the requested folder and return project-relative hits.
    pub(crate) fn search_directory(
        &self,
        query: &str,
        requested: Option<&str>,
        mode: SearchMode,
        include: &IncludeFilter,
        cancel: &AtomicBool,
    ) -> Result<SearchOutcome, ToolError> {
        let invalid = |detail| ToolError::InvalidArgs { detail };
        if query.trim().is_empty() {
            return Err(invalid("Search query must not be empty.".to_owned()));
        }
        let (root, prefix) = directory_scope(self.root(), requested)?;
        if is_excluded_path(&prefix) {
            return Err(invalid("This folder is excluded from workspace searches.".to_owned()));
        }
        let limits = SearchLimits {
            max_matches_per_file: 10,
            max_retained_matches: 100,
            max_retained_bytes: 24 * 1024,
            ..SearchLimits::default()
        };
        let mut result = find(&SearchRequest {
            root: &root,
            query,
            mode,
            overlay: &BTreeMap::new(),
            include,
            limits: &limits,
            cancel,
            generation: 0,
        }).map_err(|error| invalid(error.to_string()))?;
        let workspace_path = |path: &str| prefix.join(path).to_string_lossy().replace('\\', "/");
        for entry in &mut result.matches {
            entry.path = workspace_path(&entry.path);
        }
        for path in &mut result.partial_files {
            *path = workspace_path(path);
        }
        Ok(result)
    }
}
