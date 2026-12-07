use serde::{Deserialize, Serialize};

/// One overflow element as reported by the fixed probe.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RawOverflow {
    pub tag: String,
    pub left: f64,
    pub right: f64,
    pub width: f64,
}
/// One retained console error entry (pull-based; errors only).
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RawConsoleEntry {
    pub level: String,
    pub message: String,
}
/// Page-reported probe payload, strictly decoded before validation.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RawPageReport {
    pub origin: String,
    pub path: String,
    pub width: f64,
    pub height: f64,
    pub document_width: f64,
    pub document_height: f64,
    pub dpr: f64,
    pub dom_ready_ms: f64,
    pub load_ms: f64,
    pub scan_count: u32,
    pub overflow_total: u32,
    pub overflow: Vec<RawOverflow>,
    pub console_entries: Vec<RawConsoleEntry>,
    pub console_total: u32,
    pub console_dropped: u32,
}
/// Rust-validated measurement (page fields only; host size is added
/// by [`enrich_with_host_size`] so it cannot be forged).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidatedReport {
    pub width: f64,
    pub height: f64,
    pub document_width: f64,
    pub document_height: f64,
    pub dpr: f64,
    pub dom_ready_ms: f64,
    pub load_ms: f64,
    pub scan_count: u32,
    pub overflow_total: u32,
    pub overflow: Vec<RawOverflow>,
    pub console_entries: Vec<RawConsoleEntry>,
    pub console_total: u32,
    pub console_dropped: u32,
}

/// Final inspect payload: validated page fields + host-measured
/// window size (eng-12a improvement 3; `size_mismatch` is the named
/// diagnostic when zoom/scaling makes them diverge).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectReport {
    pub origin: String,
    pub path: String,
    #[serde(flatten)]
    pub page: ValidatedReport,
    pub host_width: Option<f64>,
    pub host_height: Option<f64>,
    pub size_mismatch: bool,
}
pub fn enrich_with_host_size(
    origin: &str,
    path: &str,
    page: ValidatedReport,
    host_width: Option<f64>,
    host_height: Option<f64>,
) -> InspectReport {
    let size_mismatch = match (host_width, host_height) {
        (Some(w), Some(h)) => (page.width - w).abs() > 1.0 || (page.height - h).abs() > 1.0,
        _ => false,
    };
    InspectReport {
        origin: origin.to_owned(),
        path: path.to_owned(),
        page,
        host_width,
        host_height,
        size_mismatch,
    }
}
