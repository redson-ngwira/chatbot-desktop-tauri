//! Integration tests for path finding and content search.
//!
//! Fixtures are unique temp dirs under `std::env::temp_dir()`
//! (pid + timestamp nanos + counter) and removed on drop.

use redchats_file_search::{
    FileSearchError, GrepMatch, GrepMode, find_by_name, find_files, grep, grep_regex,
    grep_substring,
};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

static COUNTER: AtomicU64 = AtomicU64::new(0);

struct TempDir(PathBuf);

impl TempDir {
    fn new(label: &str) -> Self {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock after epoch")
            .as_nanos();
        let unique = COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "redchats-file-search-{label}-{}-{nanos}-{unique}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).expect("create temp root");
        Self(dir)
    }

    fn path(&self) -> &Path {
        &self.0
    }

    fn write(&self, relative: &str, contents: &[u8]) -> PathBuf {
        let path = self.0.join(relative);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).expect("create parent dirs");
        }
        fs::write(&path, contents).expect("write fixture file");
        path
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn rels(paths: &[PathBuf]) -> Vec<String> {
    paths
        .iter()
        .map(|path| path.to_string_lossy().replace('\\', "/"))
        .collect()
}

#[test]
fn nested_walk_excludes_target_git_node_modules_and_hidden_dirs() {
    let root = TempDir::new("walk");
    root.write("top.txt", b"top\n");
    root.write("src/main.rs", b"fn main() {}\n");
    root.write("src/deep/nested.txt", b"deep\n");
    root.write("target/debug/build.txt", b"excluded\n");
    root.write(".git/config", b"excluded\n");
    root.write("node_modules/dep/index.js", b"excluded\n");
    root.write(".hidden/secret.txt", b"excluded\n");
    root.write(".hiddenfile.txt", b"excluded\n");

    let found = find_files(root.path(), None, 100).expect("walk succeeds");
    assert_eq!(
        rels(&found),
        ["src/deep/nested.txt", "src/main.rs", "top.txt"],
        "sorted relative paths with target/.git/node_modules/hidden pruned"
    );

    // Pattern filtering is a case-insensitive substring on the file name.
    let patterned = find_files(root.path(), Some("MAIN"), 100).expect("pattern walk");
    assert_eq!(rels(&patterned), ["src/main.rs"]);
}

#[test]
fn find_by_name_is_case_insensitive_substring_on_file_name_only() {
    let root = TempDir::new("by-name");
    root.write("docs/Annual-Report.TXT", b"x\n");
    root.write("src/report/draft.md", b"x\n");
    root.write("src/report_notes.md", b"x\n");
    root.write("needle_dir/other.txt", b"x\n");

    // Matches file names only: needle_dir/ is a directory name, so
    // other.txt must not match "needle".
    assert!(
        find_by_name(root.path(), "NEEDLE", 100)
            .expect("name search")
            .is_empty()
    );

    let found = find_by_name(root.path(), "report", 100).expect("name search");
    assert_eq!(
        rels(&found),
        ["docs/Annual-Report.TXT", "src/report_notes.md"],
        "draft.md lives in a 'report' directory but its name does not match"
    );
}

#[test]
fn max_results_caps_sorted_prefix() {
    let root = TempDir::new("cap");
    root.write("b.txt", b"x\n");
    root.write("a.txt", b"x\n");
    root.write("c.txt", b"x\n");

    assert_eq!(
        rels(&find_files(root.path(), None, 2).expect("capped walk")),
        ["a.txt", "b.txt"]
    );
    assert!(
        find_files(root.path(), None, 0)
            .expect("zero cap")
            .is_empty()
    );
}

#[test]
fn substring_grep_reports_relative_path_and_line_numbers_sorted() {
    let root = TempDir::new("grep-substring");
    root.write("a.txt", b"first\nneedle on line two\nthird\nlast needle\n");
    root.write("sub/b.txt", b"no hit\nneedle here\n");
    root.write("zzz.txt", b"nothing\n");

    let matches = grep_substring(root.path(), "needle", 100).expect("grep succeeds");
    assert_eq!(
        matches,
        vec![
            GrepMatch {
                path: PathBuf::from("a.txt"),
                line_no: 2,
                line: "needle on line two".to_owned(),
            },
            GrepMatch {
                path: PathBuf::from("a.txt"),
                line_no: 4,
                line: "last needle".to_owned(),
            },
            GrepMatch {
                path: PathBuf::from("sub/b.txt"),
                line_no: 2,
                line: "needle here".to_owned(),
            },
        ]
    );

    // Substring mode is literal: regex metacharacters are ordinary.
    root.write("meta.txt", b"value a+b literal\naab not this\na+b again\n");
    let literal = grep(root.path(), "a+b", GrepMode::Substring, 100).expect("literal grep");
    assert_eq!(literal.len(), 2);
    assert!(literal.iter().all(|m| m.line.contains("a+b")));
}

#[test]
fn regex_grep_matches_patterns() {
    let root = TempDir::new("grep-regex");
    root.write(
        "log.txt",
        b"error 42 happened\ninfo: all fine\nerror 7 again\nwarning 9\n",
    );

    let matches = grep_regex(root.path(), r"^error \d+", 100).expect("regex grep");
    assert_eq!(matches.len(), 2);
    assert_eq!(matches[0].line_no, 1);
    assert_eq!(matches[0].line, "error 42 happened");
    assert_eq!(matches[1].line_no, 3);

    // Max-matches cap keeps the sorted prefix.
    let capped = grep(root.path(), "error", GrepMode::Substring, 1).expect("capped grep");
    assert_eq!(capped.len(), 1);
    assert_eq!(capped[0].line_no, 1);
}

#[test]
fn grep_skips_binary_and_oversize_files() {
    let root = TempDir::new("grep-skips");
    // NUL within the first 8 KiB -> binary-ish, skipped even though
    // the needle text is present after the NUL.
    let mut binary = b"head\x00needle\n".to_vec();
    binary.extend_from_slice(b"needle tail\n");
    root.write("binary.dat", &binary);
    // Over 1 MiB -> skipped (checked by metadata before reading).
    let mut oversize = b"needle first\n".to_vec();
    oversize.resize(1024 * 1024 + 1, b'a');
    root.write("oversize.txt", &oversize);
    root.write("ok.txt", b"needle found\n");

    let matches = grep_substring(root.path(), "needle", 100).expect("grep succeeds");
    assert_eq!(matches.len(), 1);
    assert_eq!(matches[0].path, PathBuf::from("ok.txt"));
    assert_eq!(matches[0].line, "needle found");
}

#[test]
fn invalid_regex_is_typed_error() {
    let root = TempDir::new("bad-regex");
    root.write("a.txt", b"text\n");

    let err =
        grep(root.path(), "(unclosed", GrepMode::Regex, 10).expect_err("invalid regex must error");
    assert!(
        matches!(err, FileSearchError::InvalidRegex { ref pattern, .. } if pattern == "(unclosed"),
        "expected InvalidRegex carrying the pattern, got {err:?}"
    );
}

#[test]
fn missing_root_is_typed_error_for_all_entry_points() {
    let root = TempDir::new("missing-root");
    let missing = root.path().join("does-not-exist");
    let a_file = root.write("file.txt", b"x\n");

    for bad_root in [&missing, &a_file] {
        assert!(
            matches!(
                find_files(bad_root, None, 10),
                Err(FileSearchError::RootMissing { .. })
            ),
            "find_files must reject {bad_root:?}"
        );
        assert!(
            matches!(
                find_by_name(bad_root, "x", 10),
                Err(FileSearchError::RootMissing { .. })
            ),
            "find_by_name must reject {bad_root:?}"
        );
        assert!(
            matches!(
                grep_substring(bad_root, "x", 10),
                Err(FileSearchError::RootMissing { .. })
            ),
            "grep must reject {bad_root:?}"
        );
    }
}

#[cfg(unix)]
#[test]
fn symlinks_are_not_followed_or_listed() {
    let root = TempDir::new("symlink-root");
    let outside = TempDir::new("symlink-outside");
    root.write("real.txt", b"needle real\n");
    outside.write("outside.txt", b"needle outside\n");

    std::os::unix::fs::symlink(outside.path(), root.path().join("linked-dir"))
        .expect("symlink dir");
    std::os::unix::fs::symlink(
        outside.path().join("outside.txt"),
        root.path().join("linked-file.txt"),
    )
    .expect("symlink file");

    assert_eq!(
        rels(&find_files(root.path(), None, 100).expect("walk")),
        ["real.txt"]
    );
    let matches = grep_substring(root.path(), "needle", 100).expect("grep");
    assert_eq!(matches.len(), 1);
    assert_eq!(matches[0].path, PathBuf::from("real.txt"));
}

#[test]
fn grep_match_serializes() {
    let root = TempDir::new("serde");
    root.write("a.txt", b"hello needle\n");
    let matches = grep_substring(root.path(), "needle", 10).expect("grep");
    let json = serde_json::to_string(&matches[0]).expect("serialize match");
    assert!(json.contains("\"line_no\":1"), "json was {json}");
    assert!(json.contains("hello needle"), "json was {json}");
}

#[test]
fn empty_tree_yields_no_results() {
    let root = TempDir::new("empty");
    assert!(find_files(root.path(), None, 10).expect("walk").is_empty());
    assert!(
        grep_substring(root.path(), "needle", 10)
            .expect("grep")
            .is_empty()
    );
}
