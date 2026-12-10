use serde::Serialize;

/// Events sent from the Rust proxy to the webview over a Tauri channel.
#[derive(Clone, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum ApiEvent {
    Status {
        status: u16,
        status_text: String,
        headers: Vec<(String, String)>,
    },
    Chunk {
        data: String,
    },
    End,
    /// Typed failure (E1 additive extension, recorded 2026-12-06):
    /// stable lowercase `code` + `phase` classified in
    /// `error_classify.rs`, `message` capped at 2 KiB. `willRetry` is
    /// never a wire field -- it is the TS retry table's verdict (X-04).
    Error {
        code: &'static str,
        message: String,
        phase: &'static str,
        #[serde(skip_serializing_if = "Option::is_none")]
        status: Option<u16>,
        #[serde(skip_serializing_if = "Option::is_none")]
        retry_after_ms: Option<u64>,
    },
}
