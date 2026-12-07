//! BM25-over-code candidate ranking (RP-U19, SE-17). Experiment
//! first (see `experiment_table` test in tests/modes.rs): ranking
//! ships only because the experiment proved the occasion
//! ([`BM25_RANKING_AVAILABLE`]). Candidates are *leads to verify by
//! exact search*: re-read line-verified before any hit is shown, so
//! a stale index can mis-order leads but cannot fabricate a hit.
//! Overlay proposals merge in memory, never persisted to the index.

use crate::filter::{LimitReason, prepare_overlay};
use crate::index::{
    IndexState, build_index, delete_index, load_index, quarantine_index, save_index, tokenize,
};
use crate::search::{SearchError, SearchLimits, SearchMatch, SearchOutcome};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::time::Instant;

/// Experiment verdict (RP-U19): `true` only because the large-tree
/// fixture experiment proved BM25 recall@10 beats walk-order
/// tiering (recorded either way per spec; advertisement mirrors).
pub const BM25_RANKING_AVAILABLE: bool = true;

const BM25_K1: f64 = 1.2;
const BM25_B: f64 = 0.75;
/// Docs scored per ranked query (leads cap; cut is labelled).
pub const MAX_RANKED_CANDIDATES: usize = 500;

fn term_frequencies(text: &str) -> BTreeMap<String, u32> {
    let mut terms = BTreeMap::new();
    for token in tokenize(text) {
        *terms.entry(token).or_default() += 1;
    }
    terms
}

/// BM25 score of one doc term map for the (unique) query terms plus
/// the corpus statistics (`doc_freq`, `avg_len`, `num_docs`).
fn bm25_score(
    doc_len: usize,
    query_terms: &[String],
    doc_terms: &BTreeMap<String, u32>,
    doc_freq: &BTreeMap<String, usize>,
    avg_len: f64,
    num_docs: usize,
) -> f64 {
    if num_docs == 0 || doc_len == 0 {
        return 0.0;
    }
    let mut score = 0.0f64;
    for term in query_terms {
        let Some(&freq) = doc_terms.get(term) else {
            continue;
        };
        let df = doc_freq.get(term).copied().unwrap_or(0) as f64;
        let idf = (1.0 + (num_docs as f64 - df + 0.5) / (df + 0.5)).ln();
        let denom_adjusted = avg_len.max(1.0);
        let tf_component = (freq as f64 * (BM25_K1 + 1.0))
            / (freq as f64 + BM25_K1 * (1.0 - BM25_B + BM25_B * doc_len as f64 / denom_adjusted));
        score += idf * tf_component;
    }
    score
}

/// Ranked-search request (separate entry point: `find` with
/// [`crate::search::SearchMode::Bm25`] is a named error — the index
/// path belongs to this entry, not the stateless literal scan).
pub struct RankedRequest<'a> {
    pub root: &'a Path,
    pub query: &'a str,
    pub overlay: &'a BTreeMap<PathBuf, String>,
    pub include: &'a crate::filter::IncludeFilter,
    pub limits: &'a SearchLimits,
    pub cancel: &'a AtomicBool,
    pub generation: u64,
    /// Derived-cache index file (app-data; never in the workspace).
    pub index_path: &'a Path,
}

/// Ranked candidate search (RP-U19/SE-17). Loads or builds the local
/// index, labels its freshness in [`SearchOutcome::index_state`],
/// scores docs, then verifies candidates line-by-line against
/// current disk/overlay content.
pub fn ranked_find(request: &RankedRequest<'_>) -> Result<SearchOutcome, SearchError> {
    if !BM25_RANKING_AVAILABLE {
        return Err(SearchError::RankedUnavailable);
    }
    let chars = request.query.chars().count();
    if chars > crate::search::MAX_LITERAL_QUERY_CHARS {
        return Err(SearchError::QueryTooLong {
            chars,
            max: crate::search::MAX_LITERAL_QUERY_CHARS,
        });
    }
    let mut query_terms: Vec<String> = tokenize(request.query);
    query_terms.dedup();
    if query_terms.is_empty() {
        return Err(SearchError::InvalidQuery {
            reason: "query contains no searchable terms",
        });
    }
    crate::search::check_cancel(request.cancel)?;
    let deadline = Instant::now() + request.limits.timeout;
    let overlay = prepare_overlay(request.overlay)?;
    let shadowed: BTreeSet<String> = overlay.iter().map(|entry| entry.posix.clone()).collect();

    // Index load → freshness (corrupt ⇒ quarantine + rebuild,
    // drift ⇒ rebuild, stale-served only when rebuild fails).
    let (index, walk_files, index_state, build_reasons) = load_or_build(request, deadline)?;

    let mut reasons = build_reasons;
    let ranked = score_candidates(
        request,
        &index,
        &overlay,
        &shadowed,
        &query_terms,
        &mut reasons,
    );
    let (stored, total_matches, partial_files) = verify_candidates(
        request,
        &ranked,
        &overlay,
        &walk_files,
        &query_terms,
        deadline,
        &mut reasons,
    )?;
    // Ranked presentation order is the retention order here (BM25
    // order, lines ascending); bytes trim the tail. omit-bytes
    // round-robin retention would destroy the ranking, so reuse the
    // cost model without regrouping (SE-03 retention seam, stated).
    let retained = retain_ranked(stored, request.limits, &mut reasons);
    let omitted_count = total_matches.saturating_sub(retained.len());
    if omitted_count > 0 && !reasons.contains(&LimitReason::RetainedPage) {
        reasons.insert(LimitReason::RetainedPage);
    }
    let partial_files: Vec<String> = partial_files.into_iter().collect();
    if !partial_files.is_empty() {
        reasons.insert(LimitReason::PartialFiles);
    }
    Ok(SearchOutcome {
        generation: request.generation,
        matches: retained,
        omitted_count,
        total_matches,
        limited: !reasons.is_empty(),
        limit_reasons: reasons.into_iter().collect(),
        partial_files,
        index_state: Some(index_state),
    })
}

/// Corpus stats + BM25 scoring + candidate cap (leads only; the
/// exact verification in `verify_candidates` decides hits).
fn score_candidates(
    request: &RankedRequest<'_>,
    index: &crate::index::LocalIndex,
    overlay: &[crate::filter::OverlayEntry],
    shadowed: &BTreeSet<String>,
    query_terms: &[String],
    reasons: &mut BTreeSet<LimitReason>,
) -> Vec<(f64, String, bool)> {
    // Corpus stats over disk docs + in-memory overlay docs.
    let mut doc_freq: BTreeMap<String, usize> = BTreeMap::new();
    let mut total_len = 0usize;
    let mut scored_docs: Vec<(String, bool, BTreeMap<String, u32>)> = Vec::new();
    for doc in &index.docs {
        if shadowed.contains(&doc.posix) || !include_matches(request, &doc.posix) {
            continue;
        }
        let len: usize = doc.terms.values().map(|c| *c as usize).sum();
        total_len += len;
        for term in doc.terms.keys() {
            *doc_freq.entry(term.clone()).or_default() += 1;
        }
        scored_docs.push((doc.posix.clone(), false, doc.terms.clone()));
    }
    for entry in overlay {
        if !request.include.matches(&entry.relative) {
            continue;
        }
        let terms = term_frequencies(&entry.content);
        total_len += terms.values().map(|c| *c as usize).sum::<usize>();
        for term in terms.keys() {
            *doc_freq.entry(term.clone()).or_default() += 1;
        }
        scored_docs.push((entry.posix.clone(), true, terms));
    }
    let num_docs = scored_docs.len();
    let avg_len = if num_docs == 0 {
        0.0
    } else {
        total_len as f64 / num_docs as f64
    };
    let mut ranked: Vec<(f64, String, bool)> = scored_docs
        .iter()
        .map(|(posix, proposed, terms)| {
            let len: usize = terms.values().map(|c| *c as usize).sum();
            (
                bm25_score(len, query_terms, terms, &doc_freq, avg_len, num_docs),
                posix.clone(),
                *proposed,
            )
        })
        .filter(|(score, _, _)| *score > 0.0)
        .collect();
    ranked.sort_by(|a, b| {
        b.0.partial_cmp(&a.0)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then(a.1.cmp(&b.1))
    });
    let candidate_cut = ranked.len() > MAX_RANKED_CANDIDATES;
    ranked.truncate(MAX_RANKED_CANDIDATES);
    if candidate_cut {
        reasons.insert(LimitReason::RetainedPage);
    }

    ranked
}

/// Exact verification: re-read each ranked candidate (disk gates or
/// in-memory overlay text) and keep lines holding a query term, in
/// BM25 order with the per-file cap. Returns stored hits, the
/// verified total, and the partial-file set.
#[allow(clippy::too_many_arguments)]
fn verify_candidates(
    request: &RankedRequest<'_>,
    ranked: &[(f64, String, bool)],
    overlay: &[crate::filter::OverlayEntry],
    walk_files: &[crate::filter::WalkedFile],
    query_terms: &[String],
    deadline: Instant,
    reasons: &mut BTreeSet<LimitReason>,
) -> Result<(Vec<SearchMatch>, usize, BTreeSet<String>), SearchError> {
    let overlay_texts: BTreeMap<&str, &str> = overlay
        .iter()
        .map(|entry| (entry.posix.as_str(), entry.content.as_str()))
        .collect();
    let walked: BTreeMap<&str, &crate::filter::WalkedFile> = walk_files
        .iter()
        .map(|file| (file.posix.as_str(), file))
        .collect();
    let term_set: BTreeSet<&str> = query_terms.iter().map(String::as_str).collect();
    let mut stored: Vec<SearchMatch> = Vec::new();
    let mut total_matches = 0usize;
    let mut partial_files: BTreeSet<String> = BTreeSet::new();
    let mut per_file_reasons = BTreeSet::new();
    for (_, posix, proposed) in ranked {
        crate::search::check_cancel(request.cancel)?;
        if Instant::now() >= deadline {
            reasons.insert(LimitReason::Timeout);
            break;
        }
        let text: Option<String> = if *proposed {
            overlay_texts.get(posix.as_str()).map(|s| (*s).to_owned())
        } else if let Some(file) = walked.get(posix.as_str()) {
            read_verify_text(
                file,
                request.limits,
                &mut partial_files,
                &mut per_file_reasons,
            )
        } else {
            None
        };
        let Some(text) = text else { continue };
        let mut stored_here = 0usize;
        for (index_line, line) in text.lines().enumerate() {
            if !tokenize(line).iter().any(|t| term_set.contains(t.as_str())) {
                continue;
            }
            total_matches += 1;
            if stored_here < request.limits.max_matches_per_file {
                stored_here += 1;
                stored.push(SearchMatch {
                    path: posix.clone(),
                    line: index_line + 1,
                    column: line_column_of_term(line, query_terms),
                    excerpt: line
                        .trim()
                        .chars()
                        .take(crate::search::MAX_EXCERPT_CHARS)
                        .collect(),
                    proposed: *proposed,
                });
            } else {
                reasons.insert(LimitReason::PerFileCap);
            }
        }
    }
    reasons.extend(per_file_reasons);
    Ok((stored, total_matches, partial_files))
}

/// 1-based char column of the first query-term occurrence in a line
/// (case-insensitive; verified lines always contain one).
fn line_column_of_term(line: &str, terms: &[String]) -> usize {
    let lower = line.to_lowercase();
    terms
        .iter()
        .filter_map(|term| lower.find(term.as_str()))
        .min()
        .map_or(1, |byte| lower[..byte].chars().count() + 1)
}

fn include_matches(request: &RankedRequest<'_>, posix: &str) -> bool {
    request.include.matches(&PathBuf::from(posix))
}

/// Load the persisted index or build it, labelling freshness:
/// corrupt (any load failure) ⇒ quarantine + rebuild (S7-5);
/// fingerprint drift ⇒ rebuild; rebuild failure over a loaded
/// index ⇒ stale index served and labelled, never silent.
fn load_or_build(
    request: &RankedRequest<'_>,
    deadline: Instant,
) -> Result<
    (
        crate::index::LocalIndex,
        Vec<crate::filter::WalkedFile>,
        IndexState,
        BTreeSet<LimitReason>,
    ),
    SearchError,
> {
    let rebuild = |state: IndexState| {
        let (fresh, files, reasons) =
            build_index(request.root, request.limits, request.cancel, deadline)?;
        let _ = save_index(request.index_path, &fresh);
        Ok::<_, SearchError>((fresh, files, state, reasons))
    };
    match load_index(request.index_path) {
        Ok(Some(loaded)) => {
            match build_index(request.root, request.limits, request.cancel, deadline) {
                Ok((fresh, files, reasons)) if fresh.fingerprint == loaded.fingerprint => {
                    Ok((loaded, files, IndexState::Fresh, reasons))
                }
                Ok((fresh, files, reasons)) => {
                    let _ = save_index(request.index_path, &fresh);
                    Ok((fresh, files, IndexState::Rebuilt, reasons))
                }
                Err(_) => {
                    let files = walk_only(request)?;
                    Ok((loaded, files, IndexState::StaleServed, BTreeSet::new()))
                }
            }
        }
        Ok(None) => rebuild(IndexState::Rebuilt),
        Err(_) => {
            let _ = quarantine_index(request.index_path);
            rebuild(IndexState::QuarantinedRebuilt)
        }
    }
}

fn walk_only(request: &RankedRequest<'_>) -> Result<Vec<crate::filter::WalkedFile>, SearchError> {
    let canonical = request
        .root
        .canonicalize()
        .map_err(|_| SearchError::RootUnavailable {
            path: request.root.to_string_lossy().into_owned(),
        })?;
    if !canonical.is_dir() {
        return Err(SearchError::RootNotDirectory {
            path: request.root.to_string_lossy().into_owned(),
        });
    }
    let deadline = Instant::now() + request.limits.timeout;
    let walk = crate::filter::collect_candidates(
        &canonical,
        request.cancel,
        deadline,
        request.limits.max_entries,
    )?;
    Ok(walk.files)
}

/// Re-read a candidate for exact verification under the search caps:
/// partial files truncate at the last newline and are listed.
fn read_verify_text(
    file: &crate::filter::WalkedFile,
    limits: &SearchLimits,
    partial_files: &mut BTreeSet<String>,
    reasons: &mut BTreeSet<LimitReason>,
) -> Option<String> {
    let metadata = std::fs::metadata(&file.absolute).ok()?;
    let take = metadata.len().min(limits.max_file_bytes);
    let bytes = std::fs::read(&file.absolute).ok()?;
    let slice: &[u8] = if (bytes.len() as u64) > take {
        partial_files.insert(file.posix.clone());
        reasons.insert(LimitReason::PartialFiles);
        if metadata.len() > limits.max_file_bytes {
            reasons.insert(LimitReason::FileBytesCap);
        }
        crate::scan::at_last_newline(&bytes[..take as usize])
    } else {
        &bytes
    };
    if slice.contains(&0) {
        return None;
    }
    std::str::from_utf8(slice).ok().map(ToOwned::to_owned)
}

fn retain_ranked(
    stored: Vec<SearchMatch>,
    limits: &SearchLimits,
    reasons: &mut BTreeSet<LimitReason>,
) -> Vec<SearchMatch> {
    if limits.max_retained_matches == 0 || limits.max_retained_bytes == 0 {
        if !stored.is_empty() {
            reasons.insert(LimitReason::RetainedPage);
        }
        return Vec::new();
    }
    let mut kept: Vec<SearchMatch> = Vec::new();
    let mut bytes: usize = 0;
    for hit in stored {
        let cost = hit.path.len() + hit.excerpt.len() + 32;
        if kept.len() >= limits.max_retained_matches || bytes + cost > limits.max_retained_bytes {
            reasons.insert(LimitReason::RetainedPage);
            break;
        }
        bytes += cost;
        kept.push(hit);
    }
    kept
}

/// Delete-index path (host-internal; no command pin — see
/// [`crate::index::delete_index`]). Re-exported here as the ranked
/// surface's spelling for the host wrapper.
pub fn delete_ranked_index(index_path: &Path) -> bool {
    delete_index(index_path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn code_aware_tokenisation_splits_identifiers() {
        assert_eq!(
            tokenize("parseHTTPResponse_code42 _x io"),
            ["parse", "http", "response", "code", "42", "io"]
        );
        assert_eq!(tokenize("a bb"), ["bb"]);
    }
}
