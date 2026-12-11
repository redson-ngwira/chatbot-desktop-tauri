//! Tauri webview host for the preview (RP-F8; Context7
//! `/websites/rs_tauri` + tauri 2.13.0 sources: builder handlers
//! `on_navigation/on_new_window/on_download/on_page_load/
//! on_document_title_changed/on_permission_request`, `incognito`,
//! `devtools`, `disable_drag_drop_handler`, `initialization_script`,
//! `parent`; window `navigate/reload/eval/eval_with_callback/url/
//! set_focus/set_size/inner_size/scale_factor`). Live behaviour is
//! unverified headless (RP-M3). No-IPC gate is host-side (RP-F2):
//! label `code-preview-*`, never `"main"`, no capability created.

pub(crate) mod agent;
pub(crate) mod annotation;
mod console;
mod delegates;
mod inspect;
mod state;
mod window;

pub use console::{
    HISTORY_PROBE_SCRIPT, PICKER_SCRIPT, RULERS_OFF_SCRIPT, RULERS_ON_SCRIPT, XRAY_OFF_SCRIPT,
    XRAY_ON_SCRIPT, console_init_script,
};
pub use delegates::{
    code_close_preview, code_control_preview, code_inspect_preview, code_open_preview,
    code_preview_status,
};
pub use inspect::{
    close_preview, close_when_main_closes, drain_events, inspect_preview, is_main_destroyed, status,
};
pub use state::{PreviewEvent, PreviewPhase, PreviewStatusDto, PreviewStore};
pub(crate) use agent::{act_on_preview, inspection_available, inspect_for_agent, set_agent_inspection};
pub use window::{PaneBounds, control_preview, open_preview};

/// The fixed probe script (bundled `inspect.js`; no interpolation).
pub const INSPECT_SCRIPT: &str = include_str!("inspect.js");
