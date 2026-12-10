//! Fuzz probe logic for the parsers we own (RP-U13): journal parse
//! (`redchats-code-review::EditJournal::parse`), search
//! query/filter parse (`redchats-code-search` include patterns +
//! literal-query validation through `find_paths`), and the path
//! fence (`redchats-code-core::paths::resolve` lexical rules).
//!
//! Each probe is a total function over arbitrary bytes: malformed
//! input yields `false`, never a panic — a panic in a probe is a
//! fuzz finding. The `fuzz_targets/*` bins are one-line libFuzzer
//! wrappers; `tests/smoke.rs` runs the same probes over the checked-in
//! seed corpus under plain cargo (RP-A12-gated synthetic seeds only:
//! the code-review golden journals plus hand-authored search/path
//! seeds). No corpus byte here came from a live session.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// Bound probe input work (still far above every parser cap).
const MAX_PROBE_BYTES: usize = 1024 * 1024;

fn bounded(data: &[u8]) -> &[u8] {
    &data[..data.len().min(MAX_PROBE_BYTES)]
}

/// Journal parser probe: UTF-8 journal text in, accepted-or-not out.
pub fn journal_probe(data: &[u8]) -> bool {
    let Ok(text) = std::str::from_utf8(bounded(data)) else {
        return false;
    };
    redchats_code_review::EditJournal::parse(text, "fuzz-scope").is_ok()
}

/// Search parser probe. Input format (seeds and crash inputs alike):
/// first line = literal query, remaining lines (≤32) = include
/// patterns. Runs pattern validation + glob matching and the real
/// `find_paths` entry (which validates the literal query) over
/// [`probe_root`]. Returns whether the query/patterns were accepted
/// and the search ran.
pub fn search_probe(data: &[u8]) -> bool {
    let text = String::from_utf8_lossy(bounded(data));
    let mut lines = text.lines();
    let Some(query) = lines.next() else {
        return false;
    };
    let patterns: Vec<&str> = lines
        .take(redchats_code_search::MAX_INCLUDE_PATTERNS)
        .collect();
    let filter = match redchats_code_search::IncludeFilter::new(&patterns) {
        Ok(filter) => filter,
        Err(_) => return false,
    };
    for candidate in ["src/main.rs", "notes/synthetic.txt", "a/b/c.rs"] {
        let _ = filter.matches(Path::new(candidate));
    }
    let limits = redchats_code_search::SearchLimits::default();
    let cancel = std::sync::atomic::AtomicBool::new(false);
    redchats_code_search::find_paths(&redchats_code_search::FindPathsRequest {
        root: probe_root(),
        query,
        include: &filter,
        limits: &limits,
        cancel: &cancel,
        generation: 0,
    })
    .is_ok()
}

/// Path-fence probe: lossy text as a project-relative path against
/// [`probe_root`]; returns whether the fence accepted it. Exercises
/// the lexical rules (length/depth/components/reserved/excluded)
/// plus canonical containment and symlink rejection.
pub fn path_probe(data: &[u8]) -> bool {
    let text = String::from_utf8_lossy(bounded(data));
    let relative = Path::new(text.trim());
    redchats_code_core::paths::resolve(probe_root(), relative).is_ok()
        && redchats_code_core::paths::case_fold_key(relative).len() <= 4096
}

/// The tiny synthetic project every probe runs against: created once
/// per process under the OS temp dir (never inside the repo).
pub fn probe_root() -> &'static Path {
    static ROOT: OnceLock<PathBuf> = OnceLock::new();
    ROOT.get_or_init(|| {
        let root = std::env::temp_dir().join(format!("redchats-fuzz-probe-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::create_dir_all(root.join("src"));
        let _ = std::fs::create_dir_all(root.join("notes"));
        let _ = std::fs::write(root.join("src/main.rs"), b"fn main() {}\n");
        let _ = std::fs::write(root.join("notes/synthetic.txt"), b"needle synthetic\n");
        root
    })
    .as_path()
}
