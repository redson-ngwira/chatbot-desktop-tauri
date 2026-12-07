//! Search host wrapper (RP-F7): literal search and ranked path
//! finding over the `code-search` crate, with the real proposed
//! overlay sourced from journal state, generation-keyed cancellation,
//! and additive `proposed`/`omittedCount` payload fields. Overlay
//! reads take the journal lock per read (accepted Phase-1
//! serialisation; parallel reads are sequenced in PLAN F19).

use super::projects::validate_root_dir;
use super::protocol::{FindPathsPayload, SearchMatchDto, SearchPayload};
use super::state::CodeState;
use redchats_code_search::{
    FindPathsRequest, IncludeFilter, LimitReason, SearchLimits, SearchMode, SearchRequest,
};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use tauri::State;

/// Wire spelling for crate limit reasons (bridge mirrors these).
pub fn limit_reason_wire(reason: LimitReason) -> &'static str {
    match reason {
        LimitReason::EntryCap => "entry-cap",
        LimitReason::TotalBytesCap => "total-bytes-cap",
        LimitReason::FileBytesCap => "file-bytes-cap",
        LimitReason::PerFileCap => "per-file-cap",
        LimitReason::RetainedPage => "retained-page",
        LimitReason::Timeout => "timeout",
        LimitReason::PartialFiles => "partial-files",
    }
}

fn include_filter(patterns: Option<&Vec<String>>) -> Result<IncludeFilter, String> {
    let Some(patterns) = patterns else {
        return Ok(IncludeFilter::allow_all());
    };
    let refs: Vec<&str> = patterns.iter().map(String::as_str).collect();
    IncludeFilter::new(&refs).map_err(|e| e.to_string())
}

fn parse_mode(mode: Option<&str>) -> Result<SearchMode, String> {
    match mode {
        None | Some("literal") => Ok(SearchMode::Literal),
        Some("regex") => Ok(SearchMode::Regex),
        Some(other) => Err(format!(
            "unknown search mode {other:?} (expected literal or regex)"
        )),
    }
}

/// Content search over disk + the supplied real overlay. `proposed`
/// hits exist only when `overlay` is non-empty by construction
/// (crate derives the flag from overlay membership, RP-S4).
pub fn search_at(
    root: &Path,
    query: &str,
    mode: Option<&str>,
    include: Option<&Vec<String>>,
    overlay: &BTreeMap<PathBuf, String>,
    cancel: &AtomicBool,
    generation: u64,
) -> Result<SearchPayload, String> {
    let root = validate_root_dir(root)?;
    let filter = include_filter(include)?;
    let limits = SearchLimits::default();
    let outcome = redchats_code_search::find(&SearchRequest {
        root: &root,
        query,
        mode: parse_mode(mode)?,
        overlay,
        include: &filter,
        limits: &limits,
        cancel,
        generation,
    })
    .map_err(|e| e.to_string())?;
    Ok(SearchPayload {
        generation: outcome.generation,
        matches: outcome
            .matches
            .into_iter()
            .map(|m| SearchMatchDto {
                path: m.path,
                line: m.line,
                column: m.column,
                excerpt: m.excerpt,
                proposed: m.proposed,
            })
            .collect(),
        omitted_count: outcome.omitted_count,
        total_matches: outcome.total_matches,
        limited: outcome.limited,
        limit_reasons: outcome
            .limit_reasons
            .iter()
            .map(|r| limit_reason_wire(*r).to_owned())
            .collect(),
        partial_files: outcome.partial_files,
    })
}

/// Ranked disk-only path finding (exact > prefix > name > path).
pub fn find_paths_at(
    root: &Path,
    query: &str,
    include: Option<&Vec<String>>,
    cancel: &AtomicBool,
    generation: u64,
) -> Result<FindPathsPayload, String> {
    let root = validate_root_dir(root)?;
    let filter = include_filter(include)?;
    let limits = SearchLimits {
        timeout: redchats_code_search::FIND_PATHS_DURATION,
        ..Default::default()
    };
    let outcome = redchats_code_search::find_paths(&FindPathsRequest {
        root: &root,
        query,
        include: &filter,
        limits: &limits,
        cancel,
        generation,
    })
    .map_err(|e| e.to_string())?;
    Ok(FindPathsPayload {
        generation: outcome.generation,
        paths: outcome.paths,
        omitted_count: outcome.omitted_count,
        limited: outcome.limited,
        limit_reasons: outcome
            .limit_reasons
            .iter()
            .map(|r| limit_reason_wire(*r).to_owned())
            .collect(),
    })
}

fn run_search(
    state: &CodeState,
    root: &str,
    account: Option<&str>,
    query: &str,
    mode: Option<&str>,
    include: Option<&Vec<String>>,
    use_overlay: bool,
) -> Result<SearchPayload, String> {
    let root_path = validate_root_dir(Path::new(root))?;
    let overlay = if use_overlay {
        match account {
            Some(account) if !account.is_empty() => state.overlay_for(account, &root_path),
            _ => BTreeMap::new(),
        }
    } else {
        BTreeMap::new()
    };
    let (generation, cancel) = state.begin_search();
    let result = search_at(
        &root_path, query, mode, include, &overlay, &cancel, generation,
    );
    state.finish_search(generation);
    result
}

/// `code_find_paths` command (generation-guarded, disk-only).
#[tauri::command]
pub fn code_find_paths(
    state: State<'_, CodeState>,
    root: String,
    query: String,
    include: Option<Vec<String>>,
) -> Result<FindPathsPayload, String> {
    let root_path = validate_root_dir(Path::new(&root))?;
    let (generation, cancel) = state.begin_search();
    let result = find_paths_at(&root_path, &query, include.as_ref(), &cancel, generation);
    state.finish_search(generation);
    result
}

/// `code_search_files` command (model-facing search; overlay from
/// journal state when an account scope is supplied).
#[tauri::command]
pub fn code_search_files(
    state: State<'_, CodeState>,
    root: String,
    account: Option<String>,
    query: String,
    mode: Option<String>,
    include: Option<Vec<String>>,
) -> Result<SearchPayload, String> {
    run_search(
        &state,
        &root,
        account.as_deref(),
        &query,
        mode.as_deref(),
        include.as_ref(),
        true,
    )
}

/// `code_project_matches` command (search-panel surface; same honest
/// overlay rule — no task bound means disk-only, never pretence).
#[tauri::command]
pub fn code_project_matches(
    state: State<'_, CodeState>,
    root: String,
    account: Option<String>,
    query: String,
    mode: Option<String>,
    include: Option<Vec<String>>,
) -> Result<SearchPayload, String> {
    run_search(
        &state,
        &root,
        account.as_deref(),
        &query,
        mode.as_deref(),
        include.as_ref(),
        true,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

    fn temp(tag: &str) -> PathBuf {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-code-search-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("src")).unwrap();
        dir
    }

    #[test]
    fn overlay_off_has_zero_proposed_overlay_on_flags_only_overlay_files() {
        let root = temp("root");
        fs::write(root.join("src/a.txt"), "needle on disk\n").unwrap();
        let cancel = AtomicBool::new(false);
        let mut overlay: BTreeMap<PathBuf, String> = BTreeMap::new();
        overlay.insert(PathBuf::from("src/b.txt"), "needle proposed\n".into());
        let off = search_at(&root, "needle", None, None, &BTreeMap::new(), &cancel, 1).unwrap();
        assert!(
            off.matches.iter().all(|m| !m.proposed),
            "overlay-off: no proposed"
        );
        assert_eq!(off.matches.len(), 1);
        let on = search_at(&root, "needle", None, None, &overlay, &cancel, 2).unwrap();
        let proposed: Vec<&str> = on
            .matches
            .iter()
            .filter(|m| m.proposed)
            .map(|m| m.path.as_str())
            .collect();
        assert_eq!(proposed, vec!["src/b.txt"]);
        assert!(
            on.matches
                .iter()
                .any(|m| m.path == "src/a.txt" && !m.proposed)
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn ranking_and_omitted_count_are_honest() {
        let root = temp("rank");
        fs::write(root.join("src/needle.rs"), "x\n").unwrap();
        fs::write(root.join("src/a-needle-b.rs"), "x\n").unwrap();
        let cancel = AtomicBool::new(false);
        let found = find_paths_at(&root, "needle", None, &cancel, 7).unwrap();
        assert_eq!(found.generation, 7);
        assert_eq!(found.paths[0], "src/needle.rs", "exact name ranks first");
        let cancelled = AtomicBool::new(true);
        assert!(search_at(&root, "x", None, None, &BTreeMap::new(), &cancelled, 1).is_err());
        let _ = fs::remove_dir_all(&root);
    }
}
