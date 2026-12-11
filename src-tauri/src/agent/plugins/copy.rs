//! Capped tree copies + git clone helpers for plugin installs.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const MAX_COPY_ENTRIES: usize = 2_000;
const MAX_COPY_BYTES: u64 = 64 * 1024 * 1024;

pub(super) fn copy_tree_cap(src: &Path, dst: &Path) -> Result<(), String> {
    let mut entries = 0usize;
    let mut bytes = 0u64;
    fn walk(src: &Path, dst: &Path, entries: &mut usize, bytes: &mut u64) -> Result<(), String> {
        fs::create_dir_all(dst).map_err(|e| format!("cannot create {}: {e}", dst.display()))?;
        let mut items: Vec<PathBuf> = fs::read_dir(src)
            .map(|rd| rd.flatten().map(|e| e.path()).collect())
            .map_err(|e| format!("cannot read {}: {e}", src.display()))?;
        items.sort();
        for path in items {
            let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            if name == ".git" {
                continue;
            }
            *entries += 1;
            if *entries > MAX_COPY_ENTRIES {
                return Err("plugin folder is too large (entry limit)".to_owned());
            }
            let meta = fs::symlink_metadata(&path).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
            if meta.file_type().is_symlink() {
                continue;
            }
            let target = dst.join(&name);
            if meta.is_dir() {
                walk(&path, &target, entries, bytes)?;
            } else if meta.is_file() {
                *bytes += meta.len();
                if *bytes > MAX_COPY_BYTES {
                    return Err("plugin folder is too large (64 MiB limit)".to_owned());
                }
                fs::copy(&path, &target).map_err(|e| format!("cannot copy {}: {e}", path.display()))?;
            }
        }
        Ok(())
    }
    match walk(src, dst, &mut entries, &mut bytes) {
        Ok(()) => Ok(()),
        Err(e) => {
            let _ = fs::remove_dir_all(dst);
            Err(e)
        }
    }
}


pub(super) fn git_clone(url: &str, dst: &Path) -> Result<(), String> {
    let url = url.trim();
    if url.is_empty() || url.chars().any(char::is_control) || url.contains(char::is_whitespace) {
        return Err("invalid repository URL".to_owned());
    }
    if !(url.starts_with("https://") || url.starts_with("git@")) {
        return Err("repository URL must be https:// or git@…".to_owned());
    }
    let output = Command::new("git")
        .arg("clone").arg("--depth").arg("1").arg("--quiet").arg(url).arg(dst)
        .output()
        .map_err(|e| format!("cannot run git (is git installed?): {e}"))?;
    if !output.status.success() {
        let detail = String::from_utf8_lossy(&output.stderr).trim().to_owned();
        return Err(format!("git clone failed: {}", &detail[..detail.len().min(300)]));
    }
    Ok(())
}

pub(super) fn repo_stem(url: &str) -> String {
    let trimmed = url.trim().trim_end_matches('/');
    let last = trimmed.rsplit(['/', ':']).next().unwrap_or("repo");
    last.strip_suffix(".git").unwrap_or(last).to_owned()
}

pub(super) fn staging_dir(home: &Path, tag: &str) -> PathBuf {
    home.join(".redchats/plugins").join(format!(".installing-{tag}-{}", std::process::id()))
}
