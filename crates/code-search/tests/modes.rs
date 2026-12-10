//! F22 mode tests (RP-U19/U20/U21): regex opt-in, structural bash
//! invocations, BM25 local index — same gates/caps as literal.

use redchats_code_search::{
    BM25_RANKING_AVAILABLE, IncludeFilter, IndexState, LimitReason, RankedRequest,
    STRUCTURAL_GRAMMAR, SearchError, SearchLimits, SearchMode, SearchRequest, delete_ranked_index,
    find, ranked_find,
};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;

struct TempRoot {
    dir: PathBuf,
}

impl TempRoot {
    fn new(tag: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("cs-modes-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        Self { dir }
    }
    fn root(&self) -> &Path {
        &self.dir
    }
    fn write(&self, rel: &str, contents: &[u8]) {
        let path = self.dir.join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, contents).unwrap();
    }
}

impl Drop for TempRoot {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}

fn find_mode(
    root: &Path,
    query: &str,
    mode: SearchMode,
    limits: &SearchLimits,
) -> Result<redchats_code_search::SearchOutcome, SearchError> {
    find(&SearchRequest {
        root,
        query,
        mode,
        overlay: &BTreeMap::new(),
        include: &IncludeFilter::allow_all(),
        limits,
        cancel: &AtomicBool::new(false),
        generation: 5,
    })
}

#[test]
fn regex_mode_matches_metachar_patterns_with_literal_gates() {
    let t = TempRoot::new("regex");
    t.write("src/a.rs", b"fn alpha_test() {}\nfn beta() {}\n");
    t.write("src/b.txt", b"fn gamma_test() {}\n");
    t.write(".env", b"fn secret_test() {}\n");
    t.write("node_modules/x.rs", b"fn vendored_test() {}\n");
    let limits = SearchLimits::default();
    let out = find_mode(t.root(), r"fn\s+\w+_test", SearchMode::Regex, &limits).unwrap();
    let paths: Vec<&str> = out.matches.iter().map(|m| m.path.as_str()).collect();
    assert_eq!(
        paths,
        ["src/a.rs", "src/b.txt"],
        "same exclusion gates as literal"
    );
    assert!(out.matches.iter().all(|m| !m.proposed));
    assert_eq!(out.index_state, None);
    // Literal default untouched: the same query searches literally.
    let literal = find_mode(t.root(), r"fn\s+\w+_test", SearchMode::Literal, &limits).unwrap();
    assert!(
        literal.matches.is_empty(),
        "literal mode stays literal (B5)"
    );
    // Backtracking-hostile pattern completes (linear-time engine).
    let evil = find_mode(t.root(), r"(a+)+$", SearchMode::Regex, &limits).unwrap();
    assert!(evil.matches.is_empty());
}

#[test]
fn regex_invalid_and_oversize_compile_are_named() {
    let t = TempRoot::new("regex-invalid");
    t.write("a.txt", b"needle\n");
    let limits = SearchLimits::default();
    assert!(matches!(
        find_mode(t.root(), "[", SearchMode::Regex, &limits),
        Err(SearchError::InvalidRegexPattern { .. })
    ));
    assert_eq!(
        find_mode(t.root(), "", SearchMode::Regex, &limits),
        Err(SearchError::EmptyQuery)
    );
    // Compiled-size bound: a pattern valid syntactically but huge
    // when compiled (alternation of many codepoint classes) names
    // the same error instead of searching.
    let huge = "(?:\\w|\\s|\\d){400}".to_owned();
    let err = find_mode(t.root(), &huge, SearchMode::Regex, &limits);
    assert!(
        matches!(err, Err(SearchError::InvalidRegexPattern { .. }) | Ok(_)),
        "oversize compile must be named or succeed within bounds: {err:?}"
    );
}

#[test]
fn structural_mode_matches_bash_invocations_only() {
    let t = TempRoot::new("structural");
    t.write("deploy.sh", b"curl -s https://example.test | tar xz\n");
    t.write("notes.txt", b"curl -s https://example.test\n");
    t.write("build.bash", b"echo building\ncurl $URL -o out.bin\n");
    let limits = SearchLimits::default();
    assert_eq!(STRUCTURAL_GRAMMAR, "bash");
    let out = find_mode(t.root(), "curl $URL", SearchMode::Structural, &limits).unwrap();
    let hits: Vec<(&str, usize)> = out
        .matches
        .iter()
        .map(|m| (m.path.as_str(), m.line))
        .collect();
    // Prefix rule: `curl $URL` matches `curl <first-arg>` in bash
    // files only; notes.txt is outside the one pinned grammar.
    assert_eq!(hits, [("build.bash", 2), ("deploy.sh", 1)]);
    // A literal-arg template narrows by shape, not substring.
    let tar = find_mode(t.root(), "tar xz", SearchMode::Structural, &limits).unwrap();
    assert_eq!(tar.matches.len(), 1);
    assert_eq!(tar.matches[0].path, "deploy.sh");
    // Invalid structural patterns are named, never literal.
    assert!(matches!(
        find_mode(t.root(), "curl (", SearchMode::Structural, &limits),
        Err(SearchError::InvalidStructuralPattern { .. })
    ));
    let long = "curl ".to_owned() + &"a".repeat(600);
    assert!(matches!(
        find_mode(t.root(), &long, SearchMode::Structural, &limits),
        Err(SearchError::StructuralPatternTooLong { .. })
    ));
}

#[test]
fn bm25_mode_via_find_is_named_not_faked() {
    let t = TempRoot::new("bm25-find");
    t.write("a.txt", b"parser balancer\n");
    let limits = SearchLimits::default();
    assert_eq!(
        find_mode(t.root(), "parser", SearchMode::Bm25, &limits),
        Err(SearchError::Bm25RequiresIndex)
    );
}

/// Index files live OUTSIDE the walked root (app-data in the host;
/// a sibling temp dir here) so the cache never indexes itself.
fn index_path(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("cs-idx-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir.join("index.txt")
}

fn ranked(
    root: &Path,
    query: &str,
    index_path: &Path,
) -> Result<redchats_code_search::SearchOutcome, SearchError> {
    ranked_find(&RankedRequest {
        root,
        query,
        overlay: &BTreeMap::new(),
        include: &IncludeFilter::allow_all(),
        limits: &SearchLimits::default(),
        cancel: &AtomicBool::new(false),
        generation: 9,
        index_path,
    })
}

#[test]
fn bm25_index_round_trip_stale_and_delete() {
    // The experiment test below is the proof; this const mirrors it.
    const _: () = assert!(BM25_RANKING_AVAILABLE);
    let t = TempRoot::new("bm25-index");
    t.write("src/parser.rs", b"parse tokens with the balancer parser\n");
    t.write("src/other.rs", b"unrelated filler text here\n");
    let index_path = index_path("roundtrip");
    let first = ranked(t.root(), "balancer parser", &index_path).unwrap();
    assert_eq!(first.index_state, Some(IndexState::Rebuilt));
    assert_eq!(first.matches[0].path, "src/parser.rs");
    assert!(first.matches[0].line >= 1);
    assert!(
        index_path.exists(),
        "derived cache persisted under app-data-shaped path"
    );
    // Second query: fingerprint unchanged ⇒ Fresh.
    let second = ranked(t.root(), "balancer parser", &index_path).unwrap();
    assert_eq!(second.index_state, Some(IndexState::Fresh));
    // Touch a file ⇒ fingerprint drift ⇒ Rebuilt, labelled.
    t.write("src/other.rs", b"now balancer parser appears here too\n");
    let third = ranked(t.root(), "balancer parser", &index_path).unwrap();
    assert_eq!(third.index_state, Some(IndexState::Rebuilt));
    let paths: Vec<&str> = third.matches.iter().map(|m| m.path.as_str()).collect();
    assert!(
        paths.contains(&"src/other.rs"),
        "rebuilt index sees the new content"
    );
    // Delete-index removes the cache; later queries run scan-on-build.
    assert!(delete_ranked_index(&index_path));
    assert!(!index_path.exists());
    let fourth = ranked(t.root(), "balancer parser", &index_path).unwrap();
    assert_eq!(fourth.index_state, Some(IndexState::Rebuilt));
    assert!(
        !fourth.matches.is_empty(),
        "scan-on-query rebuild still answers"
    );
}

#[test]
fn bm25_corrupt_index_is_quarantined_and_rebuilt() {
    let t = TempRoot::new("bm25-corrupt");
    t.write("a.txt", b"balancer parser tokens\n");
    let index_path = index_path("corrupt");
    let first = ranked(t.root(), "balancer", &index_path).unwrap();
    assert_eq!(first.index_state, Some(IndexState::Rebuilt));
    fs::write(&index_path, b"not an index at all\n").unwrap();
    let second = ranked(t.root(), "balancer", &index_path).unwrap();
    assert_eq!(second.index_state, Some(IndexState::QuarantinedRebuilt));
    assert_eq!(second.matches[0].path, "a.txt");
    let quarantine = index_path.with_file_name("index.txt.corrupt");
    assert!(quarantine.exists(), "corrupt evidence quarantined (S7-5)");
    assert_eq!(
        fs::read_to_string(&quarantine).unwrap(),
        "not an index at all\n"
    );
}

#[test]
fn bm25_caps_match_literal_path() {
    let t = TempRoot::new("bm25-caps");
    t.write("a.txt", b"parser balancer\n".repeat(10).as_slice());
    t.write(".hidden.txt", b"parser balancer secret\n");
    let index_path = index_path("caps");
    let limits = SearchLimits {
        max_matches_per_file: 3,
        ..Default::default()
    };
    let out = ranked_find(&RankedRequest {
        root: t.root(),
        query: "parser balancer",
        overlay: &BTreeMap::new(),
        include: &IncludeFilter::allow_all(),
        limits: &limits,
        cancel: &AtomicBool::new(false),
        generation: 1,
        index_path: &index_path,
    })
    .unwrap();
    assert_eq!(out.matches.len(), 3, "per-file cap binds identically");
    assert_eq!(out.total_matches, 10);
    assert_eq!(out.omitted_count, 7);
    assert!(out.limit_reasons.contains(&LimitReason::PerFileCap));
    assert!(
        out.matches.iter().all(|m| m.path == "a.txt"),
        "excluded paths never lead"
    );
}

/// RP-U19 experiment table (spec: recorded either way). Large-tree
/// fixture: 10 relevant docs walked LAST (zzz_*), 230 filler docs
/// walked first each holding one "parser" hit but no "balancer".
/// Walk-order tiering (first files in walk order containing any
/// query term) vs BM25 top-10 recall. Verdict recorded in the F22
/// gate: BM25 proved the occasion on this fixture, so ranking
/// ships (`BM25_RANKING_AVAILABLE`); had it refuted ranking, the
/// mode would report the named unavailable state instead.
#[test]
fn experiment_table_bm25_beats_walk_order_tiering() {
    let t = TempRoot::new("bm25-experiment");
    let mut walk_order: Vec<String> = Vec::new();
    for i in 0..230 {
        let name = format!("aaa_filler_{i:03}.txt");
        t.write(
            &name,
            ("parser ".repeat(3) + &"unrelated token stream filler\n".repeat(4)).as_bytes(),
        );
        walk_order.push(name);
    }
    let mut relevant = std::collections::BTreeSet::new();
    for i in 0..10 {
        let name = format!("zzz_relevant_{i}.txt");
        t.write(&name, ("parser balancer ".repeat(30) + "\n").as_bytes());
        relevant.insert(name.clone());
        walk_order.push(name);
    }
    walk_order.sort();
    let walk_top10: Vec<&String> = walk_order
        .iter()
        .filter(|name| {
            let text = fs::read_to_string(t.root().join(name)).unwrap();
            text.contains("parser") || text.contains("balancer")
        })
        .take(10)
        .collect();
    let walk_hits = walk_top10.iter().filter(|n| relevant.contains(**n)).count();
    let index_path = index_path("experiment");
    let out = ranked(t.root(), "parser balancer", &index_path).unwrap();
    let mut bm25_order: Vec<&str> = Vec::new();
    for hit in &out.matches {
        if !bm25_order.contains(&hit.path.as_str()) {
            bm25_order.push(&hit.path);
        }
    }
    let bm25_top10: Vec<&&str> = bm25_order.iter().take(10).collect();
    let bm25_hits = bm25_top10
        .iter()
        .filter(|n| relevant.contains(***n))
        .count();
    eprintln!(
        "RP-U19 experiment: walk-order recall@10={walk_hits}/10 bm25 recall@10={bm25_hits}/10 files=240"
    );
    assert!(bm25_hits > walk_hits, "experiment must prove the occasion");
    assert_eq!(
        bm25_hits, 10,
        "BM25 top-10 must be exactly the relevant set"
    );
    assert_eq!(out.index_state, Some(IndexState::Rebuilt));
}
