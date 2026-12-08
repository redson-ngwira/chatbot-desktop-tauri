//! Path-find and content-search commands (`code_find_paths`,
//! `code_search_files`, `code_project_matches`).
//!
//! Wire shapes mirror `bridge/shapes/project.ts` (`FindPathsPayload`,
//! `SearchPayload`, `SearchMatch`) with ports in
//! `bridge/ports/projects.ts`. The walk/matching delegates to
//! `redchats-file-search` (`find_by_name` / `grep`): hidden entries
//! and `target`/`node_modules` are pruned, symlinks are never
//! followed, binary/oversize files are skipped by the crate.
//!
//! Host-side accounting: each call collects matches (bounded by
//! [`MAX_COLLECT`]) so `omittedCount`/`totalMatches` are real
//! counts, then retains at most [`MAX_RETAINED`]. `generation` is a
//! per-process monotonic stamp (this stateless host keeps no search
//! index generation of its own). Modes: `literal` (default) and
//! `regex` are served; `structural`/`bm25` are refused honestly
//! (absent from the mode advertisement = no claim). `include`
//! patterns are glob-lite (`*.ext`, `*name`, substring) applied to
//! project-relative paths before retention accounting.

use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

/// Matches collected per call before retention accounting.
pub const MAX_COLLECT: usize = 100_000;
/// Matches/paths retained in one payload.
pub const MAX_RETAINED: usize = 1_000;
/// Excerpt cap (chars); longer matching lines are cut at a boundary.
pub const MAX_EXCERPT_CHARS: usize = 1024;

static GENERATION: AtomicU64 = AtomicU64::new(0);

fn next_generation() -> u64 {
    GENERATION.fetch_add(1, Ordering::Relaxed) + 1
}

/// One retained content-search hit (`project.ts` `SearchMatch`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    pub path: String,
    pub line: u64,
    pub column: u64,
    pub excerpt: String,
    pub proposed: bool,
}

/// Backend mode advertisement (`project.ts`
/// `SearchModeAdvertisement`); absent field = no claim.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchModeAdvertisement {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub regex: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub structural_grammar: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bm25: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lsp: Option<bool>,
}

/// `code_search_files` / `code_project_matches` payload
/// (`project.ts` `SearchPayload`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchPayload {
    pub generation: u64,
    pub matches: Vec<SearchMatch>,
    pub omitted_count: u64,
    pub total_matches: u64,
    pub limited: bool,
    pub limit_reasons: Vec<String>,
    pub partial_files: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spill_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub capabilities: Option<SearchModeAdvertisement>,
}

/// `code_find_paths` payload (`project.ts` `FindPathsPayload`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FindPathsPayload {
    pub generation: u64,
    pub paths: Vec<String>,
    pub omitted_count: u64,
    pub limited: bool,
    pub limit_reasons: Vec<String>,
}

fn slash(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

/// Glob-lite include filter over a project-relative path.
fn include_matches(path: &str, include: Option<&[String]>) -> bool {
    let Some(patterns) = include else {
        return true;
    };
    if patterns.is_empty() {
        return true;
    }
    patterns.iter().any(|pattern| {
        if pattern == "*" {
            return true;
        }
        if let Some(suffix) = pattern.strip_prefix('*') {
            path.ends_with(suffix) || path.contains(suffix)
        } else {
            path == pattern || path.contains(pattern.as_str())
        }
    })
}

fn map_mode(mode: Option<&str>) -> Result<redchats_file_search::GrepMode, String> {
    match mode {
        None | Some("literal") => Ok(redchats_file_search::GrepMode::Substring),
        Some("regex") => Ok(redchats_file_search::GrepMode::Regex),
        Some(unsupported @ ("structural" | "bm25")) => Err(format!(
            "search mode {unsupported:?} is not advertised by this host \
             (literal and regex only); refusing instead of falling back silently"
        )),
        Some(other) => Err(format!("unknown search mode {other:?}")),
    }
}

fn excerpt_of(line: &str) -> String {
    if line.chars().count() <= MAX_EXCERPT_CHARS {
        return line.to_owned();
    }
    line.chars().take(MAX_EXCERPT_CHARS).collect()
}

fn column_of(line: &str, query: &str, mode: redchats_file_search::GrepMode) -> u64 {
    // The grep crate does not expose match spans; substring hits
    // report the true first-match column, regex hits report 1.
    if mode == redchats_file_search::GrepMode::Regex || query.is_empty() {
        return 1;
    }
    match line.find(query) {
        Some(byte_index) => (line[..byte_index].chars().count() + 1) as u64,
        None => 1,
    }
}

/// `code_find_paths` core: file-name substring over the tree.
pub fn find_paths_inner(
    root: &Path,
    query: &str,
    include: Option<&[String]>,
) -> Result<FindPathsPayload, String> {
    let collected =
        redchats_file_search::find_by_name(root, query, MAX_COLLECT).map_err(|e| e.to_string())?;
    let filtered: Vec<String> = collected
        .iter()
        .map(|p| slash(p))
        .filter(|p| include_matches(p, include))
        .collect();
    let total = filtered.len() as u64;
    let retained: Vec<String> = filtered.into_iter().take(MAX_RETAINED).collect();
    let omitted = total.saturating_sub(retained.len() as u64);
    Ok(FindPathsPayload {
        generation: next_generation(),
        limited: omitted > 0,
        limit_reasons: if omitted > 0 {
            vec!["entry-cap".to_owned()]
        } else {
            Vec::new()
        },
        paths: retained,
        omitted_count: omitted,
    })
}

/// `code_search_files` / `code_project_matches` core (the two
/// ports name the same disk search; neither carries an overlay in
/// this host slice, so `proposed` is always false).
pub fn search_inner(
    root: &Path,
    query: &str,
    mode: Option<&str>,
    include: Option<&[String]>,
) -> Result<SearchPayload, String> {
    let mode = map_mode(mode)?;
    let collected =
        redchats_file_search::grep(root, query, mode, MAX_COLLECT).map_err(|e| e.to_string())?;
    let filtered: Vec<redchats_file_search::GrepMatch> = collected
        .into_iter()
        .filter(|m| include_matches(&slash(&m.path), include))
        .collect();
    let total = filtered.len() as u64;
    let matches: Vec<SearchMatch> = filtered
        .iter()
        .take(MAX_RETAINED)
        .map(|m| SearchMatch {
            path: slash(&m.path),
            line: m.line_no as u64,
            column: column_of(&m.line, query, mode),
            excerpt: excerpt_of(&m.line),
            proposed: false,
        })
        .collect();
    let omitted = total.saturating_sub(matches.len() as u64);
    Ok(SearchPayload {
        generation: next_generation(),
        limited: omitted > 0,
        limit_reasons: if omitted > 0 {
            vec!["entry-cap".to_owned()]
        } else {
            Vec::new()
        },
        matches,
        omitted_count: omitted,
        total_matches: total,
        partial_files: Vec::new(),
        spill_path: None,
        capabilities: Some(SearchModeAdvertisement {
            regex: Some(true),
            structural_grammar: None,
            bm25: None,
            lsp: None,
        }),
    })
}

// --- Tauri commands (thin wrappers over the *_inner helpers) ---

#[tauri::command]
pub fn code_find_paths(
    root: String,
    query: String,
    include: Option<Vec<String>>,
) -> Result<FindPathsPayload, String> {
    find_paths_inner(Path::new(&root), &query, include.as_deref())
}

#[tauri::command]
pub fn code_search_files(
    root: String,
    account: Option<String>,
    query: String,
    mode: Option<String>,
    include: Option<Vec<String>>,
) -> Result<SearchPayload, String> {
    let _ = account; // accepted for port parity; disk search is account-independent
    search_inner(
        Path::new(&root),
        &query,
        mode.as_deref(),
        include.as_deref(),
    )
}

#[tauri::command]
pub fn code_project_matches(
    root: String,
    account: Option<String>,
    query: String,
    mode: Option<String>,
    include: Option<Vec<String>>,
) -> Result<SearchPayload, String> {
    let _ = account;
    search_inner(
        Path::new(&root),
        &query,
        mode.as_deref(),
        include.as_deref(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::AtomicU64;

    fn temp(tag: &str) -> PathBuf {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-agent-search-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("src")).expect("mkdir src");
        fs::write(
            dir.join("src/main.rs"),
            "fn main() {}\nlet needle = 1;\n// needle again\n",
        )
        .expect("write main");
        fs::write(dir.join("notes.txt"), "a needle in notes\n").expect("write notes");
        fs::write(dir.join("other.md"), "nothing here\n").expect("write other");
        dir
    }

    #[test]
    fn find_paths_matches_file_names_with_include_filter() {
        let root = temp("find");
        let payload = find_paths_inner(&root, "main", None).expect("find");
        assert_eq!(payload.paths, ["src/main.rs"]);
        assert_eq!(payload.omitted_count, 0);
        assert!(!payload.limited && payload.generation > 0);
        let txt = find_paths_inner(&root, "", Some(&["*.txt".to_owned()])).expect("find txt");
        assert_eq!(txt.paths, ["notes.txt"]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn search_literal_regex_and_mode_refusals() {
        let root = temp("search");
        let payload = search_inner(&root, "needle", None, None).expect("literal");
        assert_eq!(payload.total_matches, 3);
        assert_eq!(payload.matches.len(), 3);
        assert!(!payload.limited && payload.omitted_count == 0);
        assert!(payload.matches.iter().all(|m| !m.proposed));
        let caps = payload.capabilities.expect("advertisement");
        assert_eq!(caps.regex, Some(true));
        assert_eq!(caps.structural_grammar, None);
        // Column: "let needle" → needle starts at char 5.
        let line2 = payload
            .matches
            .iter()
            .find(|m| m.path == "src/main.rs" && m.line == 2)
            .expect("line2 hit");
        assert_eq!(line2.column, 5);
        let regex = search_inner(&root, "nee+dle", Some("regex"), None).expect("regex");
        assert_eq!(regex.total_matches, 3);
        assert!(
            search_inner(&root, "(", Some("regex"), None).is_err(),
            "bad regex errors"
        );
        for mode in ["structural", "bm25", "bogus"] {
            assert!(
                search_inner(&root, "needle", Some(mode), None).is_err(),
                "{mode} must be refused"
            );
        }
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn search_include_filters_before_accounting() {
        let root = temp("include");
        let payload =
            search_inner(&root, "needle", None, Some(&["*.txt".to_owned()])).expect("filtered");
        assert_eq!(payload.total_matches, 1);
        assert_eq!(payload.matches[0].path, "notes.txt");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn missing_root_errors_instead_of_empty_payload() {
        let missing = Path::new("/definitely/missing/redchats-search");
        assert!(find_paths_inner(missing, "x", None).is_err());
        assert!(search_inner(missing, "x", None, None).is_err());
    }

    #[test]
    fn include_matcher_glob_lite_rules() {
        assert!(include_matches("a/b.rs", None));
        assert!(include_matches("a/b.rs", Some(&[])));
        assert!(include_matches("a/b.rs", Some(&["*.rs".to_owned()])));
        assert!(!include_matches("a/b.rs", Some(&["*.txt".to_owned()])));
        assert!(include_matches("a/b.rs", Some(&["b.rs".to_owned()])));
        assert!(include_matches("a/b.rs", Some(&["*".to_owned()])));
    }
}
