//! Shared helpers for the host integration tests (RP-A3 / RP-M9).
//!
//! RP-A12 provenance: every fixture and seed consumed here is
//! synthetic + hand-authored (stamp: RP-A12 v1, 2026-12-06, F1 owner) —
//! invented ids/paths/text, no real paths/hosts/secrets, nothing
//! recorded from a live session. No scanner claim is made here; the
//! planted-secret proof leg is F11's (V-26).

use redchats_code_core::scope_digest;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

/// Synthetic account scope used by every fixture (never a real id).
pub const ACCOUNT: &str = "synthetic-account";

static COUNTER: AtomicU64 = AtomicU64::new(0);

/// A temp project root + temp journal dir, removed on drop.
pub struct TempProject {
    pub base: PathBuf,
    pub root: PathBuf,
    pub journal_dir: PathBuf,
}

impl TempProject {
    pub fn new(tag: &str) -> Self {
        let n = COUNTER.fetch_add(1, Ordering::Relaxed);
        let base = std::env::temp_dir().join(format!(
            "redchats-host-tests-{tag}-{}-{n}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&base);
        let root = base.join("project");
        let journal_dir = base.join("journal");
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&journal_dir).unwrap();
        Self {
            base,
            root,
            journal_dir,
        }
    }

    pub fn write(&self, rel: &str, contents: &[u8]) -> PathBuf {
        let path = self.root.join(rel);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(&path, contents).unwrap();
        path
    }

    pub fn read(&self, rel: &str) -> Vec<u8> {
        fs::read(self.root.join(rel)).unwrap()
    }

    pub fn exists(&self, rel: &str) -> bool {
        self.root.join(rel).exists()
    }

    /// `<journal_dir>/<scope_digest(account, root)>.json` (RP-A3 pin).
    pub fn journal_file(&self) -> PathBuf {
        self.journal_dir
            .join(format!("{}.json", scope_digest(ACCOUNT, &self.root)))
    }
}

impl Drop for TempProject {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.base);
    }
}

/// Workspace root, derived from this package's manifest dir
/// (`src-tauri/`) — never from the process working directory.
pub fn workspace_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("host package manifest dir has a workspace parent")
        .to_path_buf()
}

/// Read a crate-owned golden journal by its workspace-relative path
/// (RP-A3/G-22 home: `crates/code-review/tests/fixtures/journals/`).
/// A missing fixture fails loudly, naming the path.
pub fn code_review_journal_fixture(name: &str) -> String {
    let rel = Path::new("crates/code-review/tests/fixtures/journals").join(name);
    let path = workspace_root().join(&rel);
    fs::read_to_string(&path).unwrap_or_else(|error| {
        panic!(
            "golden journal fixture {} unreadable: {error}",
            path.display()
        )
    })
}

/// `src-tauri/tests/fixtures/code-tools/` (F0-T6 replay fixtures).
pub fn code_tools_fixtures_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/code-tools")
}

/// Recursively copy a fixture seed tree into a temp project root.
pub fn copy_tree(src: &Path, dst: &Path) {
    fs::create_dir_all(dst).unwrap();
    for entry in fs::read_dir(src).unwrap() {
        let entry = entry.unwrap();
        let target = dst.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy_tree(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), &target).unwrap();
        }
    }
}

/// Every regular file under `root`, as
/// `relative/path -> bytes` with `/` separators (byte-exact compare).
pub fn tree_files(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fn walk(dir: &Path, prefix: &Path, out: &mut BTreeMap<String, Vec<u8>>) {
        let mut entries: Vec<_> = fs::read_dir(dir)
            .unwrap()
            .map(|entry| entry.unwrap())
            .collect();
        entries.sort_by_key(|entry| entry.file_name());
        for entry in entries {
            let rel = prefix.join(entry.file_name());
            if entry.file_type().unwrap().is_dir() {
                walk(&entry.path(), &rel, out);
            } else {
                out.insert(
                    rel.to_string_lossy().replace('\\', "/"),
                    fs::read(entry.path()).unwrap(),
                );
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(root, Path::new(""), &mut out);
    out
}

/// F0-T6 normalisation: the temp root becomes `{{root}}`; everything
/// else stays byte-exact.
pub fn normalize_root(text: &str, root: &Path) -> String {
    text.replace(&*root.to_string_lossy(), "{{root}}")
}
