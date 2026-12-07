//! Search/spill/LSP DTOs (extracted from protocol.rs for size;
//! `crate::code::protocol::*` paths preserved via re-export there).

use serde::{Deserialize, Serialize};

// --- Search payloads (RP-F7; `proposed`/`omittedCount` are additive) ---

/// One retained content-search hit (mirrors crate `SearchMatch`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatchDto {
    pub path: String,
    pub line: usize,
    pub column: usize,
    pub excerpt: String,
    pub proposed: bool,
}

/// `code_search_files` / `code_project_matches` payload.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchPayload {
    pub generation: u64,
    pub matches: Vec<SearchMatchDto>,
    pub omitted_count: usize,
    pub total_matches: usize,
    pub limited: bool,
    pub limit_reasons: Vec<String>,
    pub partial_files: Vec<String>,
    /// F22 additive: backend spill locator for omitted results
    /// (SE-07). Absent until the host spills this result set.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spill_path: Option<String>,
    /// F22 additive: mode advertisement (RP-U19/U20/U21/U25).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub capabilities: Option<SearchModeAdvertisement>,
}

/// F22 mode advertisement (bridge `SearchModeAdvertisement` mirror):
/// absent field = no claim. `structural_grammar` names the one
/// pinned grammar (RP-U21); `bm25` only when the RP-U19 experiment
/// passed; `lsp` only when a language server is routed (RP-U25).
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

/// `code_find_paths` payload (disk-only ranking; no `proposed` field).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FindPathsPayload {
    pub generation: u64,
    pub paths: Vec<String>,
    pub omitted_count: usize,
    pub limited: bool,
    pub limit_reasons: Vec<String>,
}

// --- Spill store (RP-U18 / B-U4; F22 additive pin) ---

/// `saveText` result (bridge `SpillLocator` mirror): opaque locator,
/// whole spilled byte count, in-band retrieval hint. Mints host-side
/// in the private spill store; the TS side only carries it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpillLocator {
    pub locator: String,
    pub bytes: u64,
    pub retrieval_hint: String,
}

/// `code_read_spill` result (bridge `SpillReadResult` mirror):
/// whole stored text read back. Reads are exempt from re-spilling.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpillReadResult {
    pub locator: String,
    pub text: String,
    pub bytes: u64,
}

// --- LSP host (RP-U25 / SE-13; IPC-only, no new command) ---

/// One navigation location (bridge `LspLocation` mirror).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LspLocationDto {
    pub path: String,
    pub line: usize,
    pub column: usize,
}

/// Closed-op navigation result (bridge `LspNavigationResult`
/// mirror): `state` is `"ok"` or `"unavailable-by-platform"` (never
/// an empty result masquerading as not-found); `op` is the SE-13
/// spelling (`definition`|`references`|`implementation`|`hover`|
/// `workspaceSymbol`|`documentSymbol`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LspNavigationResultDto {
    pub state: String,
    pub op: String,
    pub locations: Vec<LspLocationDto>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}
