//! Exec-in-worktree cwd guard helpers.
//!
//! [`in_worktree`] is a simple canonical-path prefix check: both
//! paths are canonicalized (symlinks resolved, `.`/`..` collapsed)
//! and `path` must start with `root`. This is deliberately *not*
//! git-truth — it does not consult `.git`, worktree metadata, or
//! nested repositories. It only answers "is this directory inside
//! that directory tree right now", which is the guard a host wants
//! before running a command with a caller-supplied `cwd`. A path
//! that cannot be canonicalized (e.g. it does not exist) is treated
//! as outside the worktree: fail-closed.

use std::path::Path;

use crate::ExecError;

/// Whether `path` is inside `root` by canonical path prefix.
///
/// Both paths are canonicalized first; if either fails (missing
/// path, permission error), this returns `false`.
pub fn in_worktree(root: &Path, path: &Path) -> bool {
    let (Ok(root), Ok(path)) = (root.canonicalize(), path.canonicalize()) else {
        return false;
    };
    path.starts_with(root)
}

/// [`in_worktree`] as a fallible guard: `Ok(())` when `path` is
/// inside `root`, otherwise [`ExecError::OutsideWorktree`].
pub fn ensure_in_worktree(root: &Path, path: &Path) -> Result<(), ExecError> {
    if in_worktree(root, path) {
        Ok(())
    } else {
        Err(ExecError::OutsideWorktree {
            root: root.to_path_buf(),
            path: path.to_path_buf(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temp_root(tag: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("redchats-exec-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).expect("create temp root");
        root
    }

    #[test]
    fn nested_path_is_in_worktree_and_outside_path_is_not() {
        let root = temp_root("worktree");
        let nested = root.join("a").join("b");
        std::fs::create_dir_all(&nested).expect("create nested dir");

        assert!(in_worktree(&root, &nested));
        assert!(in_worktree(&root, &root));
        assert!(ensure_in_worktree(&root, &nested).is_ok());

        let outside = std::env::temp_dir();
        assert!(!in_worktree(&root, &outside));
        assert!(matches!(
            ensure_in_worktree(&root, &outside),
            Err(ExecError::OutsideWorktree { .. })
        ));

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn missing_paths_are_outside() {
        let root = temp_root("worktree-missing");
        let missing = root.join("does-not-exist");
        assert!(!in_worktree(&root, &missing));
        assert!(!in_worktree(&missing, &root));
        let _ = std::fs::remove_dir_all(&root);
    }
}
