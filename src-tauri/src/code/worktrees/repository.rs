use super::super::{git::run_git, paths::scope_digest};
use std::{
    fs,
    path::{Path, PathBuf},
};

pub(super) struct Repository {
    common: PathBuf,
    pub(super) managed: PathBuf,
}

pub(super) struct Checkout {
    pub(super) path: PathBuf,
    pub(super) branch: String,
    pub(super) primary: bool,
}

fn git_path(root: &Path, args: &[&str]) -> Result<PathBuf, String> {
    let path = run_git(root, args)?;
    fs::canonicalize(path.trim_end_matches(['\r', '\n'])).map_err(|error| error.to_string())
}

impl Repository {
    pub(super) fn open(root: &Path, data: &Path, account: &str) -> Result<Self, String> {
        let top = git_path(root, &["rev-parse", "--show-toplevel"])
            .map_err(|_| "Worktrees require a Git working checkout.")?;
        if top != root {
            return Err("Open the repository root to manage worktrees.".into());
        }
        let common = git_path(
            root,
            &["rev-parse", "--path-format=absolute", "--git-common-dir"],
        )?;
        let key = scope_digest(&format!("{account}\0{}", common.to_string_lossy()));
        let managed = data.join("code-worktrees").join(key);
        Ok(Self { common, managed })
    }

    pub(super) fn checkouts(&self, root: &Path) -> Result<Vec<Checkout>, String> {
        let output = run_git(root, &["worktree", "list", "--porcelain", "-z"])?;
        Ok(output
            .split("\0\0")
            .enumerate()
            .filter_map(|(index, record)| {
                let mut attributes = record.split('\0');
                let path = attributes.next()?.strip_prefix("worktree ")?;
                let path = fs::canonicalize(path).ok()?;
                if !path.is_dir() {
                    return None;
                }
                let mut branch = String::new();
                for item in attributes {
                    if item == "bare" || item == "prunable" || item.starts_with("prunable ") {
                        return None;
                    }
                    if let Some(name) = item.strip_prefix("branch refs/heads/") {
                        branch = name.to_owned();
                    }
                }
                let primary = index == 0;
                (primary || path == root || path.parent() == Some(&self.managed)).then_some(
                    Checkout {
                        path,
                        branch,
                        primary,
                    },
                )
            })
            .collect())
    }

    pub(super) fn verify(&self, path: &Path) -> Result<(), String> {
        let common = git_path(
            path,
            &["rev-parse", "--path-format=absolute", "--git-common-dir"],
        )?;
        if common != self.common || git_path(path, &["rev-parse", "--show-toplevel"])? != path {
            return Err("The checkout no longer belongs to this repository.".into());
        }
        Ok(())
    }
}
