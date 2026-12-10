//! Seed-corpus smoke test for the RP-U13 fuzz probes (plain cargo;
//! no cargo-fuzz, no libFuzzer run claimed). Every file under
//! `corpus/<target>/` is fed through its probe; known-good seeds must
//! classify as accepted and known-bad ones as refused, and nothing
//! may panic. RP-A12: all seeds synthetic/hand-authored (golden
//! journals copied from crates/code-review fixtures; search/path
//! seeds hand-authored for their named cases).

use std::fs;
use std::path::Path;

fn corpus(target: &str) -> Vec<(String, Vec<u8>)> {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("corpus")
        .join(target);
    let mut out = Vec::new();
    for entry in fs::read_dir(&dir)
        .unwrap_or_else(|e| panic!("corpus dir {} unreadable: {e}", dir.display()))
    {
        let entry = entry.unwrap();
        let name = entry.file_name().to_string_lossy().into_owned();
        out.push((name, fs::read(entry.path()).unwrap()));
    }
    out.sort();
    assert!(!out.is_empty(), "corpus/{target} must not be empty");
    out
}

fn seed<'a>(seeds: &'a [(String, Vec<u8>)], name: &str) -> &'a [u8] {
    seeds
        .iter()
        .find(|(n, _)| n == name)
        .unwrap_or_else(|| panic!("seed {name} missing"))
        .1
        .as_slice()
}

#[test]
fn journal_probe_classifies_the_golden_seeds() {
    let seeds = corpus("journal_parser");
    for (name, bytes) in &seeds {
        let accepted = redchats_code_fuzz::journal_probe(bytes);
        match name.as_str() {
            "version-mismatch.json" => assert!(!accepted, "{name} must be refused"),
            _ => assert!(accepted, "{name} must parse"),
        }
    }
    assert!(!redchats_code_fuzz::journal_probe(b"\xff\xfe not utf8"));
    assert!(!redchats_code_fuzz::journal_probe(b""));
    assert!(!redchats_code_fuzz::journal_probe(b"{\"version\":1}"));
    assert!(!redchats_code_fuzz::journal_probe(&vec![
        b'a';
        13 * 1024 * 1024
    ]));
}

#[test]
fn search_probe_classifies_query_and_filter_seeds() {
    let seeds = corpus("search_parser");
    for (name, bytes) in &seeds {
        // Every seed runs to completion (no panic); acceptance of the
        // named valid seed is asserted below.
        let _ = redchats_code_fuzz::search_probe(bytes);
        let _ = name;
    }
    assert!(redchats_code_fuzz::search_probe(seed(
        &seeds,
        "valid-query-and-filter.txt"
    )));
    // Oversize literal query is refused by the entry-point validation.
    let long_query = format!("{}\n*.rs\n", "q".repeat(600));
    assert!(!redchats_code_fuzz::search_probe(long_query.as_bytes()));
    assert!(!redchats_code_fuzz::search_probe(b""));
    assert!(!redchats_code_fuzz::search_probe(b"\n"));
}

#[test]
fn path_probe_classifies_fence_seeds() {
    let seeds = corpus("path_parser");
    for (name, bytes) in &seeds {
        let accepted = redchats_code_fuzz::path_probe(bytes);
        match name.as_str() {
            "ok-main-rs.txt" | "ok-nested.txt" => assert!(accepted, "{name} must resolve"),
            _ => assert!(!accepted, "{name} must be refused by the fence"),
        }
    }
    assert!(!redchats_code_fuzz::path_probe(b""));
    assert!(!redchats_code_fuzz::path_probe(b"/absolute.rs"));
    assert!(!redchats_code_fuzz::path_probe(&vec![b'a'; 4096]));
}
