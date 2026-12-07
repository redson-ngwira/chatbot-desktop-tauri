use redchats_code_search::{
    FindPathsOutcome, FindPathsRequest, IncludeFilter, LimitReason, SearchError, SearchLimits,
    SearchMode, SearchOutcome, SearchRequest, find, find_paths,
};
use std::collections::BTreeMap;
use std::fs;
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::time::Duration;

struct TempRoot {
    dir: PathBuf,
}

impl TempRoot {
    fn new(tag: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("cs-test-{}-{tag}", std::process::id()));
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

type Overlay = BTreeMap<PathBuf, String>;

fn run(
    root: &Path,
    query: &str,
    overlay: &Overlay,
    include: &IncludeFilter,
    limits: &SearchLimits,
) -> Result<SearchOutcome, SearchError> {
    find(&SearchRequest {
        root,
        query,
        mode: SearchMode::Literal,
        overlay,
        include,
        limits,
        cancel: &AtomicBool::new(false),
        generation: 7,
    })
}

fn go(root: &Path, query: &str) -> Result<SearchOutcome, SearchError> {
    let allow = IncludeFilter::allow_all();
    let limits = SearchLimits::default();
    run(root, query, &BTreeMap::new(), &allow, &limits)
}

fn go_limits(
    root: &Path,
    query: &str,
    limits: &SearchLimits,
) -> Result<SearchOutcome, SearchError> {
    let allow = IncludeFilter::allow_all();
    run(root, query, &BTreeMap::new(), &allow, limits)
}

fn go_overlay(root: &Path, query: &str, overlay: &Overlay) -> Result<SearchOutcome, SearchError> {
    let allow = IncludeFilter::allow_all();
    let limits = SearchLimits::default();
    run(root, query, overlay, &allow, &limits)
}

fn go_include(
    root: &Path,
    query: &str,
    include: &IncludeFilter,
) -> Result<SearchOutcome, SearchError> {
    let limits = SearchLimits::default();
    run(root, query, &BTreeMap::new(), include, &limits)
}

fn finder(root: &Path, query: &str, limits: &SearchLimits) -> FindPathsOutcome {
    let allow = IncludeFilter::allow_all();
    find_paths(&FindPathsRequest {
        root,
        query,
        include: &allow,
        limits,
        cancel: &AtomicBool::new(false),
        generation: 99,
    })
    .unwrap()
}

fn limits_with(mutate: impl FnOnce(&mut SearchLimits)) -> SearchLimits {
    let mut limits = SearchLimits::default();
    mutate(&mut limits);
    limits
}

fn hit_paths(outcome: &SearchOutcome) -> Vec<&str> {
    outcome.matches.iter().map(|m| m.path.as_str()).collect()
}

fn lines(outcome: &SearchOutcome) -> Vec<usize> {
    outcome.matches.iter().map(|m| m.line).collect()
}

fn overlay_of(pairs: &[(&str, &str)]) -> Overlay {
    pairs
        .iter()
        .map(|(p, t)| (PathBuf::from(p), (*t).to_owned()))
        .collect()
}

#[test]
fn literal_metacharacters_are_literal_and_case_sensitive() {
    let t = TempRoot::new("literal");
    t.write(
        "a.txt",
        b"literal .* and [ bracket\nCaseSensitive\ncasesensitive\n",
    );
    let star = go(t.root(), ".*").unwrap();
    assert_eq!(
        (
            star.generation,
            star.matches.len(),
            star.matches[0].line,
            star.limited
        ),
        (7, 1, 1, false)
    );
    assert_eq!(go(t.root(), "[").unwrap().matches[0].line, 1);
    assert_eq!(lines(&go(t.root(), "CaseSensitive").unwrap()), [2]);
    assert_eq!(lines(&go(t.root(), "casesensitive").unwrap()), [3]);
}

#[test]
fn query_validation_rejects_empty_newline_and_overlong() {
    let t = TempRoot::new("query");
    t.write("a.txt", b"needle\n");
    assert_eq!(go(t.root(), ""), Err(SearchError::EmptyQuery));
    assert!(matches!(
        go(t.root(), "a\nb"),
        Err(SearchError::InvalidQuery { .. })
    ));
    let long = "a".repeat(513);
    assert_eq!(
        go(t.root(), &long),
        Err(SearchError::QueryTooLong {
            chars: 513,
            max: 512
        })
    );
}

#[test]
fn overlay_shadows_disk_and_flags_proposed_only_from_overlay() {
    let t = TempRoot::new("overlay");
    t.write("src/a.rs", b"needle on disk\n");
    t.write("src/b.rs", b"needle on disk\n");
    let overlay = overlay_of(&[
        ("src/a.rs", "no hits here\n"),
        ("src/b.rs", "needle proposed\n"),
        ("src/new.rs", "needle brand new\n"),
    ]);
    let out = go_overlay(t.root(), "needle", &overlay).unwrap();
    assert_eq!(hit_paths(&out), ["src/b.rs", "src/new.rs"]);
    assert!(out.matches.iter().all(|m| m.proposed));
}

#[test]
fn empty_overlay_is_disk_only_with_no_proposed_hits() {
    let t = TempRoot::new("disk-only");
    t.write("a.rs", b"needle\n");
    let out = go(t.root(), "needle").unwrap();
    assert_eq!(out.matches.len(), 1);
    assert!(!out.matches[0].proposed);
}

#[test]
fn overlay_path_validation_and_excluded_proposals() {
    let t = TempRoot::new("overlay-invalid");
    t.write("a.rs", b"needle disk\n");
    let bad = overlay_of(&[("../escape.rs", "needle\n")]);
    assert!(matches!(
        go_overlay(t.root(), "needle", &bad),
        Err(SearchError::InvalidOverlayPath { .. })
    ));
    let excluded = overlay_of(&[(".env", "needle secret\n")]);
    let out = go_overlay(t.root(), "needle", &excluded).unwrap();
    assert_eq!(hit_paths(&out), ["a.rs"]);
    assert!(!out.matches[0].proposed);
}

#[test]
fn per_file_cap_excess_counts_toward_omitted() {
    let t = TempRoot::new("omitted");
    t.write("a.txt", b"needle\n".repeat(10).as_slice());
    let limits = limits_with(|l| l.max_matches_per_file = 3);
    let out = go_limits(t.root(), "needle", &limits).unwrap();
    assert_eq!(out.matches.len(), 3);
    assert_eq!(out.total_matches, 10);
    assert_eq!(out.omitted_count, 7);
    assert!(out.limited);
    assert!(out.limit_reasons.contains(&LimitReason::PerFileCap));
    assert!(!out.limit_reasons.contains(&LimitReason::RetainedPage));
}

#[test]
fn round_robin_retention_is_fair_across_top_level_dirs() {
    let t = TempRoot::new("fair");
    t.write("aaa/f.txt", b"needle\n".repeat(10).as_slice());
    t.write("bbb/f.txt", b"needle\n".repeat(10).as_slice());
    let limits = limits_with(|l| l.max_retained_matches = 4);
    let out = go_limits(t.root(), "needle", &limits).unwrap();
    assert_eq!(
        hit_paths(&out),
        ["aaa/f.txt", "aaa/f.txt", "bbb/f.txt", "bbb/f.txt"]
    );
    assert_eq!(lines(&out), [1, 2, 1, 2]);
    assert_eq!(out.total_matches, 20);
    assert_eq!(out.omitted_count, 16);
    assert!(out.limit_reasons.contains(&LimitReason::RetainedPage));
}

#[test]
fn cancel_discards_all_results() {
    let t = TempRoot::new("cancel");
    t.write("a.txt", b"needle\n");
    let err = find(&SearchRequest {
        root: t.root(),
        query: "needle",
        mode: SearchMode::Literal,
        overlay: &BTreeMap::new(),
        include: &IncludeFilter::allow_all(),
        limits: &SearchLimits::default(),
        cancel: &AtomicBool::new(true),
        generation: 7,
    });
    assert_eq!(err, Err(SearchError::Cancelled));
}

#[test]
fn include_filter_scopes_and_validates_patterns() {
    let t = TempRoot::new("include");
    t.write("src/a.rs", b"needle\n");
    t.write("src/b.txt", b"needle\n");
    t.write("other/c.rs", b"needle\n");
    let rs_only = IncludeFilter::new(&["*.rs"]).unwrap();
    assert_eq!(
        hit_paths(&go_include(t.root(), "needle", &rs_only).unwrap()),
        ["other/c.rs", "src/a.rs"]
    );
    let src_rs = IncludeFilter::new(&["src/*.rs"]).unwrap();
    assert_eq!(
        hit_paths(&go_include(t.root(), "needle", &src_rs).unwrap()),
        ["src/a.rs"]
    );
    assert!(IncludeFilter::new(&[""]).is_err());
    assert!(IncludeFilter::new(&["/absolute.rs"]).is_err());
    assert!(IncludeFilter::new(&["../*.rs"]).is_err());
}

#[test]
fn find_paths_ranks_exact_prefix_name_then_path() {
    let t = TempRoot::new("find-paths");
    for rel in [
        "utilities/helper.rs",
        "myutil.rs",
        "a/util_helper.rs",
        "util.rs",
        "util",
        "unrelated.txt",
    ] {
        t.write(rel, b"nothing ranked by content\n");
    }
    let out = finder(t.root(), "util", &SearchLimits::default());
    assert_eq!(out.generation, 99);
    assert_eq!(
        out.paths,
        [
            "util",
            "util.rs",
            "a/util_helper.rs",
            "myutil.rs",
            "utilities/helper.rs"
        ]
    );
    let limits = limits_with(|l| l.max_retained_matches = 2);
    let capped = finder(t.root(), "util", &limits);
    assert_eq!(capped.paths, ["util", "util.rs"]);
    assert_eq!(capped.omitted_count, 3);
    assert!(capped.limit_reasons.contains(&LimitReason::RetainedPage));
}

#[test]
fn nul_and_non_utf8_files_are_isolated() {
    let t = TempRoot::new("binary");
    t.write("a.txt", b"needle\x00needle after nul\n");
    let mut bad = vec![0xff, 0xfe];
    bad.extend_from_slice(b"needle\n");
    t.write("b.txt", &bad);
    t.write("c.txt", b"needle\n");
    assert_eq!(hit_paths(&go(t.root(), "needle").unwrap()), ["c.txt"]);
}

#[test]
fn excerpt_is_bounded_with_column() {
    let t = TempRoot::new("excerpt");
    let mut line = "a".repeat(500);
    line.push_str("needle");
    line.push_str(&"b".repeat(500));
    line.push('\n');
    t.write("a.txt", line.as_bytes());
    let out = go(t.root(), "needle").unwrap();
    assert_eq!(out.matches.len(), 1);
    let hit = &out.matches[0];
    assert_eq!((hit.line, hit.column), (1, 501));
    assert!(hit.excerpt.contains("needle"));
    assert!(hit.excerpt.chars().count() <= 280);
}

#[test]
fn hidden_generated_and_credential_paths_are_never_searched() {
    let t = TempRoot::new("excluded");
    // Core allows `.github`/`.env.example`; the search tier is stricter.
    for rel in [
        ".secret.txt",
        ".hidden/inner.txt",
        ".github/workflows/ci.yml",
        ".env.example",
        "node_modules/pkg/index.js",
        "src/credentials.json",
        "keys/server.pem",
    ] {
        t.write(rel, b"needle\n");
    }
    t.write("normal.txt", b"needle\n");
    assert_eq!(hit_paths(&go(t.root(), "needle").unwrap()), ["normal.txt"]);
}

#[test]
fn gitignored_files_are_never_searched() {
    let t = TempRoot::new("gitignore");
    t.write(".gitignore", b"ignored.txt\n");
    t.write("ignored.txt", b"needle\n");
    t.write("kept.txt", b"needle\n");
    assert_eq!(hit_paths(&go(t.root(), "needle").unwrap()), ["kept.txt"]);
}

#[cfg(unix)]
#[test]
fn symlink_escape_is_not_searched() {
    let t = TempRoot::new("symlink");
    let outside = TempRoot::new("symlink-outside");
    outside.write("secret.txt", b"needle outside\n");
    std::os::unix::fs::symlink(outside.root().join("secret.txt"), t.root().join("link.txt"))
        .unwrap();
    std::os::unix::fs::symlink(outside.root(), t.root().join("linkdir")).unwrap();
    t.write("kept.txt", b"needle inside\n");
    assert_eq!(hit_paths(&go(t.root(), "needle").unwrap()), ["kept.txt"]);
}

#[test]
fn partial_file_truncates_at_last_newline_and_is_listed_distinctly() {
    let t = TempRoot::new("partial");
    t.write("big.txt", b"needle here\n".repeat(10).as_slice());
    let limits = limits_with(|l| l.max_file_bytes = 30);
    let out = go_limits(t.root(), "needle", &limits).unwrap();
    assert_eq!(out.partial_files, ["big.txt"]);
    assert_eq!(lines(&out), [1, 2]);
    assert_eq!(out.omitted_count, 0);
    assert!(out.limit_reasons.contains(&LimitReason::PartialFiles));
    assert!(out.limit_reasons.contains(&LimitReason::FileBytesCap));
}

#[test]
fn entry_cap_and_timeout_are_named_limit_reasons() {
    let t = TempRoot::new("caps");
    t.write("a.txt", b"needle\n");
    t.write("b.txt", b"needle\n");
    let limits = limits_with(|l| l.max_entries = 1);
    let out = go_limits(t.root(), "needle", &limits).unwrap();
    assert_eq!(out.matches.len(), 1);
    assert!(out.limit_reasons.contains(&LimitReason::EntryCap));
    let limits = limits_with(|l| l.timeout = Duration::ZERO);
    let out = go_limits(t.root(), "needle", &limits).unwrap();
    assert!(out.matches.is_empty());
    assert_eq!(out.limit_reasons, [LimitReason::Timeout]);
}

#[test]
fn regex_entry_enforces_bound_and_invalid_is_named_not_literal() {
    let t = TempRoot::new("regex-entry");
    t.write("a.txt", b"a[b and needle\n");
    let limits = SearchLimits::default();
    let allow = IncludeFilter::allow_all();
    let empty: Overlay = BTreeMap::new();
    let cancel = AtomicBool::new(false);
    let mut request = SearchRequest {
        root: t.root(),
        query: "[",
        mode: SearchMode::Regex,
        overlay: &empty,
        include: &allow,
        limits: &limits,
        cancel: &cancel,
        generation: 3,
    };
    assert!(matches!(
        find(&request),
        Err(SearchError::InvalidRegexPattern { .. })
    ));
    let long = "a".repeat(513);
    request.query = &long;
    assert!(matches!(
        find(&request),
        Err(SearchError::RegexPatternTooLong {
            chars: 513,
            max: 512
        })
    ));
}

#[test]
fn large_file_many_lines_finds_last_line() {
    let t = TempRoot::new("large");
    let mut writer = BufWriter::new(fs::File::create(t.root().join("many.txt")).unwrap());
    for _ in 0..1_000_000 {
        writeln!(writer, "filler line").unwrap();
    }
    writeln!(writer, "final-needle").unwrap();
    drop(writer);
    let limits = limits_with(|l| {
        l.max_file_bytes = 64 * 1024 * 1024;
        l.max_total_bytes = 128 * 1024 * 1024;
    });
    let out = go_limits(t.root(), "final-needle", &limits).unwrap();
    assert_eq!(out.matches.len(), 1);
    assert_eq!(out.matches[0].line, 1_000_001);
}
