//! Temp-dir integration tests for `RepoMap` and `snippet`.

use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use redchats_context_fragments::fragments::{MAX_PROMPT_TEXT_CHARS, RepoMap, snippet};

struct TempDir(PathBuf);

impl TempDir {
    fn new() -> Self {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        static COUNTER: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
        let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!(
            "redchats-context-fragments-test-{}-{n}-{nonce}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).expect("create temp dir");
        Self(dir)
    }

    fn write(&self, relative: &str, content: impl AsRef<[u8]>) -> PathBuf {
        let path = self.0.join(relative);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).expect("create parent dirs");
        }
        fs::write(&path, content).expect("write file");
        path
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn repo_map_includes_text_files_and_skips_the_rest() {
    let dir = TempDir::new();
    dir.write("src/main.rs", "fn main() {}\n");
    dir.write("README.md", "# Title\n\ntext\n");
    dir.write("empty.txt", "");
    // Excluded: skipped dirs, hidden entries, binary, oversized.
    dir.write(".git/config", "secret\n");
    dir.write("target/build.rs", "fn x() {}\n");
    dir.write("node_modules/pkg/index.js", "x\n");
    dir.write(".hidden.rs", "hidden\n");
    dir.write(".secret/inside.rs", "hidden\n");
    dir.write("binary.bin", [0u8, 159, 146, 150]);
    dir.write("big.txt", "a".repeat(300 * 1024));

    let map = RepoMap::build(&dir.0, 100).expect("build repo map");
    let paths: Vec<&str> = map.files.iter().map(|f| f.path.as_str()).collect();
    assert_eq!(paths, vec!["README.md", "empty.txt", "src/main.rs"]);

    let main = map.files.iter().find(|f| f.path == "src/main.rs").unwrap();
    assert_eq!(main.lines, 1);
    assert_eq!(main.bytes, 13);
    let readme = map.files.iter().find(|f| f.path == "README.md").unwrap();
    assert_eq!(readme.lines, 3);
}

#[test]
fn repo_map_respects_max_files_deterministically() {
    let dir = TempDir::new();
    dir.write("b.txt", "b\n");
    dir.write("a.txt", "a\n");
    dir.write("c.txt", "c\n");

    let map = RepoMap::build(&dir.0, 2).expect("build repo map");
    let paths: Vec<&str> = map.files.iter().map(|f| f.path.as_str()).collect();
    assert_eq!(paths, vec!["a.txt", "b.txt"]);

    let empty = RepoMap::build(&dir.0, 0).expect("build with zero cap");
    assert!(empty.files.is_empty());
}

#[test]
fn repo_map_rejects_missing_and_file_roots() {
    let dir = TempDir::new();
    let file = dir.write("a.txt", "a\n");
    assert!(RepoMap::build(dir.0.join("nope"), 10).is_err());
    assert!(RepoMap::build(&file, 10).is_err());
}

#[test]
fn snippet_reads_inclusive_range() {
    let dir = TempDir::new();
    let file = dir.write("code.rs", "one\ntwo\nthree\nfour\nfive\n");

    let frag = snippet(&file, 2, 4).expect("snippet");
    assert_eq!(frag.start_line, 2);
    assert_eq!(frag.end_line, 4);
    assert_eq!(frag.content, "two\nthree\nfour");
    assert_eq!(frag.id, format!("{}:2-4", file.to_string_lossy()));
    assert_eq!(frag.path, file.to_string_lossy());
}

#[test]
fn snippet_clamps_both_ends() {
    let dir = TempDir::new();
    let file = dir.write("code.rs", "one\ntwo\nthree\n"); // no trailing line

    // start 0 clamps to 1; end beyond EOF clamps to the last line.
    let frag = snippet(&file, 0, 999).expect("snippet");
    assert_eq!(frag.start_line, 1);
    assert_eq!(frag.end_line, 3);
    assert_eq!(frag.content, "one\ntwo\nthree");

    let tail = snippet(&file, 3, 999).expect("snippet");
    assert_eq!(tail.content, "three");
}

#[test]
fn snippet_errors_on_bad_ranges() {
    let dir = TempDir::new();
    let file = dir.write("code.rs", "one\ntwo\nthree\n");

    assert!(snippet(&file, 3, 2).is_err(), "start > end must error");
    assert!(
        snippet(&file, 99, 100).is_err(),
        "start beyond EOF+1 must error"
    );
    assert!(snippet(dir.0.join("missing.rs"), 1, 1).is_err());
}

#[test]
fn snippet_one_past_eof_is_empty() {
    let dir = TempDir::new();
    let file = dir.write("code.rs", "one\ntwo\n");
    let frag = snippet(&file, 3, 3).expect("one-past-EOF snippet");
    assert_eq!(frag.content, "");
    assert_eq!(frag.start_line, 3);
    assert_eq!(frag.end_line, 3);
}

#[test]
fn prompt_text_is_capped_and_marked() {
    let dir = TempDir::new();
    for i in 0..400 {
        dir.write(
            &format!("module_{i:04}_with_a_fairly_long_file_name.rs"),
            "x\n",
        );
    }
    let map = RepoMap::build(&dir.0, 10_000).expect("build repo map");
    let text = map.to_prompt_text();
    assert!(text.len() <= MAX_PROMPT_TEXT_CHARS, "len = {}", text.len());
    assert!(text.ends_with("… (truncated)"));
    assert!(text.starts_with("Repository map for "));
    assert!(text.contains("- module_0000_with_a_fairly_long_file_name.rs"));
}
