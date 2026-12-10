//! Path-find and content-search commands (`code_find_paths`,
//! `code_search_files`, `code_project_matches`).
//!
//! The shared code-search crate walks and reads workspace files. This
//! module translates its results to the existing desktop IPC shape.

use redchats_code_search::{
    FindPathsRequest, IncludeFilter, LimitReason, SearchLimits, SearchMode, SearchRequest,
    find, find_workspace_paths,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

/// Matches/paths retained in one payload.
const MAX_RETAINED: usize = 1_000;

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

fn include_filter(patterns: Option<&[String]>) -> Result<IncludeFilter, String> {
    let patterns: Vec<_> = patterns.unwrap_or_default().iter().map(String::as_str).collect();
    IncludeFilter::new(&patterns).map_err(|error| error.to_string())
}

fn map_mode(mode: Option<&str>) -> Result<SearchMode, String> {
    match mode {
        None | Some("literal") => Ok(SearchMode::Literal),
        Some("regex") => Ok(SearchMode::Regex),
        Some(unsupported @ ("structural" | "bm25")) => Err(format!(
            "search mode {unsupported:?} is not advertised by this host \
             (literal and regex only); refusing instead of falling back silently"
        )),
        Some(other) => Err(format!("unknown search mode {other:?}")),
    }
}

fn limit_labels(reasons: Vec<LimitReason>) -> Vec<String> {
    reasons.into_iter().map(|reason| match reason {
        LimitReason::EntryCap => "entry-cap",
        LimitReason::TotalBytesCap => "total-bytes-cap",
        LimitReason::FileBytesCap => "file-bytes-cap",
        LimitReason::PerFileCap => "per-file-cap",
        LimitReason::RetainedPage => "retained-page",
        LimitReason::Timeout => "timeout",
        LimitReason::PartialFiles => "partial-files",
    }.to_owned()).collect()
}

/// `code_find_paths` core: ranked paths or an include-filtered listing.
pub fn find_paths_inner(
    root: &Path,
    query: &str,
    include: Option<&[String]>,
) -> Result<FindPathsPayload, String> {
    let outcome = find_workspace_paths(&FindPathsRequest {
        root, query, include: &include_filter(include)?,
        limits: &SearchLimits {
            max_retained_matches: MAX_RETAINED,
            timeout: redchats_code_search::FIND_PATHS_DURATION,
            ..SearchLimits::default()
        },
        cancel: &AtomicBool::new(false), generation: next_generation(),
    }, MAX_RETAINED).map_err(|error| error.to_string())?;
    Ok(FindPathsPayload {
        generation: outcome.generation,
        limited: outcome.limited,
        limit_reasons: limit_labels(outcome.limit_reasons),
        paths: outcome.paths,
        omitted_count: outcome.omitted_count as u64,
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
    let outcome = find(&SearchRequest {
        root, query, mode: map_mode(mode)?, include: &include_filter(include)?,
        overlay: &BTreeMap::new(),
        limits: &SearchLimits { max_retained_matches: MAX_RETAINED, ..SearchLimits::default() },
        cancel: &AtomicBool::new(false), generation: next_generation(),
    }).map_err(|error| error.to_string())?;
    Ok(SearchPayload {
        generation: outcome.generation,
        limited: outcome.limited,
        limit_reasons: limit_labels(outcome.limit_reasons),
        matches: outcome.matches.into_iter().map(|hit| SearchMatch {
            path: hit.path, line: hit.line as u64, column: hit.column as u64,
            excerpt: hit.excerpt, proposed: hit.proposed,
        }).collect(),
        omitted_count: outcome.omitted_count as u64,
        total_matches: outcome.total_matches as u64,
        partial_files: outcome.partial_files,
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
pub async fn code_find_paths(
    root: String,
    query: String,
    include: Option<Vec<String>>,
) -> Result<FindPathsPayload, String> {
    tauri::async_runtime::spawn_blocking(move || {
        find_paths_inner(Path::new(&root), &query, include.as_deref())
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn code_search_files(
    root: String,
    account: Option<String>,
    query: String,
    mode: Option<String>,
    include: Option<Vec<String>>,
) -> Result<SearchPayload, String> {
    let _ = account; // accepted for port parity; disk search is account-independent
    search_command(root, query, mode, include).await
}

#[tauri::command]
pub async fn code_project_matches(
    root: String,
    account: Option<String>,
    query: String,
    mode: Option<String>,
    include: Option<Vec<String>>,
) -> Result<SearchPayload, String> {
    let _ = account;
    search_command(root, query, mode, include).await
}

async fn search_command(
    root: String, query: String, mode: Option<String>, include: Option<Vec<String>>,
) -> Result<SearchPayload, String> {
    tauri::async_runtime::spawn_blocking(move || {
        search_inner(Path::new(&root), &query, mode.as_deref(), include.as_deref())
    }).await.map_err(|error| error.to_string())?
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
    fn desktop_search_uses_workspace_ignores_and_reports_match_columns() {
        let root = temp("ignored");
        fs::write(root.join(".gitignore"), "notes.txt\n").unwrap();
        let hits = search_inner(&root, "nee+dle", Some("regex"), None).unwrap();
        assert_eq!(hits.total_matches, 2);
        assert!(hits.matches.iter().all(|hit| hit.path == "src/main.rs"));
        assert_eq!(hits.matches.iter().find(|hit| hit.line == 2).unwrap().column, 5);
        assert!(find_paths_inner(&root, "notes", None).unwrap().paths.is_empty());
        let _ = fs::remove_dir_all(&root);
    }
}
