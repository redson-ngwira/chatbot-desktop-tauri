//! Search host wrapper (RP-F7): literal search and ranked path
//! finding over the `code-search` crate, with the real proposed
//! overlay sourced from journal state, generation-keyed cancellation,
//! and additive `proposed`/`omittedCount` payload fields. Overlay
//! reads take the journal lock per read (accepted Phase-1
//! serialisation; parallel reads are sequenced in PLAN F19).

use super::host::lsp;
use super::projects::validate_root_dir;
use super::protocol::{FindPathsPayload, SearchMatchDto, SearchModeAdvertisement, SearchPayload};
use super::state::CodeState;
use redchats_code_search::{
    CoalescingInvalidator, FindPathsRequest, IncludeFilter, IndexWatcher, LimitReason,
    RankedRequest, SearchLimits, SearchMode, SearchOutcome, SearchRequest,
};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex, OnceLock};
use tauri::{AppHandle, Manager, State};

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
        Some("structural") => Ok(SearchMode::Structural),
        Some("bm25") => Ok(SearchMode::Bm25),
        Some(other) => Err(format!(
            "unknown search mode {other:?} (expected literal, regex, structural or bm25)"
        )),
    }
}

/// F22 mode advertisement (RP-U19/U20/U21/U25; bridge
/// `SearchModeAdvertisement` mirror). `bm25` only when the RP-U19
/// experiment proved ranking; `lsp` only when a server is routed.
fn mode_advertisement() -> SearchModeAdvertisement {
    SearchModeAdvertisement {
        regex: Some(true),
        structural_grammar: Some(redchats_code_search::STRUCTURAL_GRAMMAR.to_owned()),
        bm25: Some(redchats_code_search::BM25_RANKING_AVAILABLE),
        lsp: lsp::advertised().then_some(true),
    }
}

fn payload_of(outcome: SearchOutcome) -> SearchPayload {
    SearchPayload {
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
        spill_path: None,
        capabilities: Some(mode_advertisement()),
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
    let mode = parse_mode(mode)?;
    if mode == SearchMode::Bm25 {
        return Err("bm25 mode requires the local ranked index (ranked_search_at)".to_owned());
    }
    let outcome = redchats_code_search::find(&SearchRequest {
        root: &root,
        query,
        mode,
        overlay,
        include: &filter,
        limits: &limits,
        cancel,
        generation,
    })
    .map_err(|e| e.to_string())?;
    Ok(payload_of(outcome))
}

/// Per-root index watchers (RP-U19): `notify` feeds only the
/// coalescing invalidator; the query-time fingerprint stays the
/// correctness mechanism when a watcher cannot spawn.
type WatcherEntry = (Arc<CoalescingInvalidator>, IndexWatcher);
static INDEX_WATCHERS: OnceLock<Mutex<BTreeMap<PathBuf, WatcherEntry>>> = OnceLock::new();

fn ensure_index_watcher(root: &Path) {
    let canonical = root.canonicalize().unwrap_or_else(|_| root.to_path_buf());
    let registry = INDEX_WATCHERS.get_or_init(|| Mutex::new(BTreeMap::new()));
    let mut guard = registry.lock().unwrap_or_else(|e| e.into_inner());
    if guard.contains_key(&canonical) {
        return;
    }
    let invalidator = Arc::new(CoalescingInvalidator::new());
    if let Ok(watcher) = IndexWatcher::spawn(&canonical, Arc::clone(&invalidator)) {
        guard.insert(canonical, (invalidator, watcher));
    }
}

fn index_dirty(root: &Path) -> bool {
    let canonical = root.canonicalize().unwrap_or_else(|_| root.to_path_buf());
    let Some(registry) = INDEX_WATCHERS.get() else {
        return false;
    };
    let guard = registry.lock().unwrap_or_else(|e| e.into_inner());
    guard
        .get(&canonical)
        .is_some_and(|(invalidator, _)| invalidator.take_dirty())
}

/// BM25 ranked search (RP-U19/SE-17): local index under `index_path`
/// (app-data derived cache), candidates verified by exact re-read
/// in the crate. A dirty watcher invalidates the cached file first
/// (fingerprint drift rebuilds regardless).
pub fn ranked_search_at(
    root: &Path,
    query: &str,
    include: Option<&Vec<String>>,
    overlay: &BTreeMap<PathBuf, String>,
    cancel: &AtomicBool,
    generation: u64,
    index_path: &Path,
) -> Result<SearchPayload, String> {
    let root = validate_root_dir(root)?;
    let filter = include_filter(include)?;
    let limits = SearchLimits::default();
    ensure_index_watcher(&root);
    if index_dirty(&root) {
        let _ = redchats_code_search::delete_index(index_path);
    }
    let outcome = redchats_code_search::ranked_find(&RankedRequest {
        root: &root,
        query,
        overlay,
        include: &filter,
        limits: &limits,
        cancel,
        generation,
        index_path,
    })
    .map_err(|e| e.to_string())?;
    Ok(payload_of(outcome))
}

/// `<app-data>/code-search-index/<root_digest>/index.txt` (derived,
/// deletable, never in the workspace — SE-17).
fn search_index_path(app: &AppHandle, root: &Path) -> Result<PathBuf, String> {
    let digest = redchats_code_core::paths::root_digest(root);
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("code-search-index").join(digest).join("index.txt"))
        .map_err(|e| format!("app data dir unavailable: {e}"))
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

#[allow(clippy::too_many_arguments)]
fn run_search(
    app: &AppHandle,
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
    let result = if mode == Some("bm25") {
        match search_index_path(app, &root_path) {
            Ok(index_path) => ranked_search_at(
                &root_path,
                query,
                include,
                &overlay,
                &cancel,
                generation,
                &index_path,
            ),
            Err(error) => Err(error),
        }
    } else {
        search_at(
            &root_path, query, mode, include, &overlay, &cancel, generation,
        )
    };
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
    app: AppHandle,
    state: State<'_, CodeState>,
    root: String,
    account: Option<String>,
    query: String,
    mode: Option<String>,
    include: Option<Vec<String>>,
) -> Result<SearchPayload, String> {
    run_search(
        &app,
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
    app: AppHandle,
    state: State<'_, CodeState>,
    root: String,
    account: Option<String>,
    query: String,
    mode: Option<String>,
    include: Option<Vec<String>>,
) -> Result<SearchPayload, String> {
    run_search(
        &app,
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
mod tests;
