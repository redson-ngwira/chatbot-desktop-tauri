//! Preview host module (RP-F8): embedded browser child webview in
//! the main window (manual browsing unrestricted: any http/https).
//! Three-rights boundary (eng-12a): human drives, host runs only
//! fixed scripts/closed actions, only bounded validated measurements
//! return. Page JS gets no IPC (RP-F2: child label is never
//! `"main"`). Wiring: delegates
//! `code_open_preview/control/inspect/status/close_preview`
//! (re-exported from `webview`) take host-resolved `(owner,
//! project)`; manage one `PreviewStore`, call
//! `webview::close_when_main_closes` on main close, pull
//! `webview::status`/`drain_events`. RP-U27 picker seam
//! (`webview::PICKER_SCRIPT`, [`validate_pick_payload`]) is F11-only.

pub mod webview;
pub(crate) mod dev_server;
pub(crate) mod web_fetch;

mod address;
mod dto;
mod error;
mod pick;
mod report;
mod validation;

pub use address::{
    PreviewAction, clamp_viewport, classify_manual_navigation, classify_navigation, origin_of,
    parse_address, path_pin, sanitize_bounds, valid_preview_id,
};
pub use dto::{PreviewCloseDto, PreviewControlDto, PreviewOpenedDto};
pub use error::{
    BlockedReason, MAX_ADDRESS_BYTES, MAX_CONSOLE_ENTRIES, MAX_CONSOLE_MESSAGE_CHARS,
    MAX_OVERFLOW_SHOWN, MAX_REPORT_BYTES, MAX_SCAN, MAX_TAG_CHARS, PreviewError,
};
pub use pick::{PickPayload, RawPick, RawPickRect, validate_pick_payload};
pub use report::{
    InspectReport, RawConsoleEntry, RawOverflow, RawPageReport, ValidatedReport,
    enrich_with_host_size,
};
pub use validation::validate_report;
pub use webview::{
    PaneBounds, PreviewStatusDto, PreviewStore, code_close_preview, code_control_preview,
    code_inspect_preview, code_open_preview, code_preview_status,
};
