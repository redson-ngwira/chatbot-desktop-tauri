//! Agent-module seam to the real preview implementation.
//!
//! Preview panes live in the sibling `crate::preview` module
//! (`src-tauri/src/preview/`): origin-locked T0/T1-lite webviews
//! behind the `code_open_preview` / `code_control_preview` /
//! `code_inspect_preview` / `code_close_preview` delegates. Those
//! commands are registered via `host_commands` in `lib.rs` against
//! the main-webview gate; this module copies no code — it only
//! re-exports the sibling module's real public surface so agent
//! code can speak of preview types through the `agent` tree.

pub use crate::preview::{
    BlockedReason, InspectReport, MAX_ADDRESS_BYTES, MAX_CONSOLE_ENTRIES,
    MAX_CONSOLE_MESSAGE_CHARS, MAX_OVERFLOW_SHOWN, MAX_REPORT_BYTES, MAX_SCAN, MAX_TAG_CHARS,
    PickPayload, PreviewAction, PreviewCloseDto, PreviewControlDto, PreviewError,
    PreviewOpenedDto, PreviewStore, RawConsoleEntry, RawOverflow, RawPageReport, RawPick,
    RawPickRect, ValidatedReport, clamp_viewport, classify_navigation, code_close_preview,
    code_control_preview, code_inspect_preview, code_open_preview, enrich_with_host_size,
    origin_of, parse_address, path_pin, valid_preview_id, validate_pick_payload, validate_report,
};
