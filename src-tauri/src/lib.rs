mod api;
mod browser;
mod clipboard;
/// Code-mode host adapters. `pub` (like `preview`/`terminal` below)
/// so the RP-A3/F0-T6 host integration tests in `src-tauri/tests/`
/// can drive `CodeState`/adapters below the Tauri seam, headless.
pub mod code;
mod cookies;
mod folders;
// Sibling-owned (wave 3b-1 parallel agent): terminal session delegates
// and preview delegates are plain fns in those module roots; the
// #[tauri::command] registration bodies below (`host_commands`)
// delegate to them and manage their stores, per their wiring contracts.
pub mod preview;
pub mod terminal;

/// Registration bodies for sibling/platform commands whose delegates
/// live outside `code/` (terminal, preview) plus `api_origin_info`.
/// Kept in a submodule so `generate_handler!` path registration does
/// not collide with command macros at the crate root.
mod host_commands {
    use serde::Serialize;
    use std::path::Path;
    use tauri::{AppHandle, State};

    /// RP-A9 exposure: origin (not secret) + its source + an opaque
    /// Rust-computed account hash for catalog cache identity
    /// `(accountHash, origin)`. The raw account id arrives by value
    /// and is hashed here; it is never stored by the host. Startup
    /// loudness lives in `api/state.rs`: a present-but-invalid
    /// `REDCHATS_API_ORIGIN` refuses at startup naming the variable
    /// (the default applies only when unset), and the startup
    /// decision is recorded as `AppState::origin_source`, reported
    /// here. The account id itself is genuinely unavailable at
    /// startup (the host holds no signed-in account identity), so
    /// the hash stays bridge-supplied per call — hashed here, raw id
    /// never stored or exposed.
    #[derive(Debug, Clone, PartialEq, Eq, Serialize)]
    #[serde(rename_all = "camelCase")]
    pub struct OriginInfo {
        pub origin: String,
        pub source: String,
        pub account_hash: String,
    }

    /// `api_origin_info` platform command (main-webview gate applies).
    #[tauri::command]
    pub fn api_origin_info(
        state: State<'_, crate::api::AppState>,
        account_id: String,
    ) -> Result<OriginInfo, String> {
        if account_id.trim().is_empty() {
            return Err("account id is required".to_owned());
        }
        Ok(OriginInfo {
            origin: state.backend.clone(),
            source: state.origin_source.to_owned(),
            account_hash: redchats_code_core::paths::sha256_hex(account_id.as_bytes()),
        })
    }

    // --- Terminal registration bodies (delegate to sibling fns) ---
    // Owner/project arrive from the bridge today; the sibling registry
    // re-verifies the session binding (owner+project+generation) on
    // every op and refuses foreign ids. Host-resolved account
    // population (RP-F9 wiring contract) lands with RP-A9 state.

    #[tauri::command]
    pub fn terminal_start(
        state: State<'_, crate::terminal::TerminalRegistry>,
        owner: String,
        project: String,
        cols: u16,
        rows: u16,
    ) -> Result<crate::terminal::TerminalStartDto, String> {
        crate::terminal::terminal_start(&state, &owner, Path::new(&project), cols, rows)
    }

    #[tauri::command]
    pub fn terminal_write(
        state: State<'_, crate::terminal::TerminalRegistry>,
        owner: String,
        project: String,
        session_id: String,
        data: String,
    ) -> Result<crate::terminal::TerminalWriteDto, String> {
        crate::terminal::terminal_write(&state, &owner, Path::new(&project), &session_id, &data)
    }

    #[tauri::command]
    pub fn terminal_resize(
        state: State<'_, crate::terminal::TerminalRegistry>,
        owner: String,
        project: String,
        session_id: String,
        cols: u16,
        rows: u16,
    ) -> Result<crate::terminal::TerminalResizeDto, String> {
        crate::terminal::terminal_resize(
            &state,
            &owner,
            Path::new(&project),
            &session_id,
            cols,
            rows,
        )
    }

    #[tauri::command]
    pub fn terminal_close(
        state: State<'_, crate::terminal::TerminalRegistry>,
        owner: String,
        project: String,
        session_id: String,
    ) -> Result<crate::terminal::TerminalCloseDto, String> {
        crate::terminal::terminal_close(&state, &owner, Path::new(&project), &session_id)
    }

    #[tauri::command]
    pub fn terminal_list(
        state: State<'_, crate::terminal::TerminalRegistry>,
        owner: String,
        project: String,
    ) -> Result<Vec<crate::terminal::TerminalInfoDto>, String> {
        crate::terminal::terminal_list(&state, &owner, Path::new(&project))
    }

    // --- Preview registration bodies (delegate to sibling fns) ---

    #[tauri::command]
    pub fn code_open_preview(
        app: AppHandle,
        state: State<'_, crate::preview::PreviewStore>,
        owner: String,
        project: String,
        id: String,
        address: String,
    ) -> Result<crate::preview::PreviewOpenedDto, String> {
        crate::preview::code_open_preview(&app, &state, &owner, Path::new(&project), &id, &address)
    }

    #[tauri::command]
    pub fn code_control_preview(
        state: State<'_, crate::preview::PreviewStore>,
        owner: String,
        project: String,
        action: crate::preview::PreviewAction,
    ) -> Result<crate::preview::PreviewControlDto, String> {
        crate::preview::code_control_preview(&state, &owner, Path::new(&project), &action)
    }

    #[tauri::command]
    pub fn code_inspect_preview(
        state: State<'_, crate::preview::PreviewStore>,
        owner: String,
        project: String,
    ) -> Result<crate::preview::InspectReport, String> {
        crate::preview::code_inspect_preview(&state, &owner, Path::new(&project))
    }

    #[tauri::command]
    pub fn code_close_preview(
        state: State<'_, crate::preview::PreviewStore>,
        owner: String,
        project: String,
    ) -> Result<crate::preview::PreviewCloseDto, String> {
        crate::preview::code_close_preview(&state, &owner, Path::new(&project))
    }
}

/// RP-F10 window-close seam (drain-then-force): the first main-window
/// close request ends the active Code run (an executing call keeps the
/// run `stopping` until it settles, so prepare refuses new work with
/// the busy literal), begins terminal shutdown (no new terminal
/// sessions admitted), and closes any open preview; it returns `true`
/// so the caller `prevent_close()`s. A second close request forces
/// terminal shutdown, closes the preview again (idempotent), ends any
/// run begun meanwhile, and returns `false` so the close proceeds.
/// Split from the Tauri closure so host integration tests can drive
/// it below the window seam (Context7 `/websites/rs_tauri`:
/// `Builder::on_window_event` + `CloseRequestApi::prevent_close`).
pub fn window_close_drain_or_force(
    code_state: &code::state::CodeState,
    terminal: &terminal::TerminalRegistry,
    preview: &preview::PreviewStore,
    close_requested: &std::sync::atomic::AtomicBool,
) -> bool {
    use std::sync::atomic::Ordering;
    if let Ok(Some(run_id)) =
        code_state.with_run(|run| Ok(run.as_ref().map(|run| run.run_id.clone())))
    {
        let _ = code::execution::end_at(code_state, &run_id);
    }
    if close_requested.swap(true, Ordering::SeqCst) {
        terminal.force_shutdown();
        let _ = preview::webview::close_when_main_closes(preview);
        false
    } else {
        terminal.begin_shutdown();
        let _ = preview::webview::close_when_main_closes(preview);
        true
    }
}

pub fn run() {
    // RP-U15: bounded redacting tracing subscriber (in-memory ring,
    // 512 records / 256 KiB, no network). Idempotent; failure is
    // non-fatal (logging must never block startup).
    let _ = code::observability::init();
    let commands: fn(tauri::ipc::Invoke<tauri::Wry>) -> bool = tauri::generate_handler![
        api::commands::api_request,
        api::commands::cancel_request,
        api::commands::save_file,
        host_commands::api_origin_info,
        folders::pick_folder,
        clipboard::clipboard_files,
        browser::open_app_connection,
        browser::open_google_sign_in,
        // Code firm pins (27): projects/files/search/context.
        code::projects::code_open_folder,
        code::projects::code_root,
        code::projects::code_projects,
        code::projects::code_reopen_project,
        code::files::code_list_files,
        code::files::code_read_file,
        code::files::code_read_document,
        code::search::code_find_paths,
        code::search::code_search_files,
        code::search::code_project_matches,
        // Spill pin (additive, F22/RP-U18; bridge B-U4 ports/spill.ts).
        code::spill::code_read_spill,
        // External-editor pin (additive, F21/RP-U23; bridge hostSeams.ts).
        code::host::editor::code_open_external_editor,
        code::context::code_project_context,
        // Proposals & journal review.
        code::files::code_stage_document,
        code::files::code_changes,
        code::files::code_review,
        code::files::code_undo,
        code::files::code_forget_edit,
        // Versioning: git, PRs, worktrees (no create: P14 gate open).
        code::git::summary::code_git_status,
        code::git::code_git_action,
        code::git::pull_request::code_pull_request_context,
        code::git::pull_request::code_open_pull_request,
        code::git::worktrees::code_worktrees,
        code::git::worktrees::code_switch_worktree,
        // Runs & tool execution.
        code::execution::code_begin_run,
        code::execution::code_prepare_tool,
        code::execution::code_execute_tool,
        code::execution::code_end_run,
        code::execution::code_execution_capabilities,
        // Preview firm pins (4, sibling-owned delegates).
        host_commands::code_open_preview,
        host_commands::code_control_preview,
        host_commands::code_inspect_preview,
        host_commands::code_close_preview,
        // Terminal additive pins (5, sibling-owned delegates).
        host_commands::terminal_start,
        host_commands::terminal_write,
        host_commands::terminal_resize,
        host_commands::terminal_close,
        host_commands::terminal_list,
    ];
    let close_requested = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    tauri::Builder::default()
        // RP-F10: first main-window close drains (prevent_close),
        // second forces (close proceeds); preview windows never
        // intercept. `Destroyed` re-runs the preview seam (idempotent).
        .on_window_event({
            let close_requested = std::sync::Arc::clone(&close_requested);
            move |window, event| {
                use tauri::Manager;
                if window.label() != "main" {
                    return;
                }
                match event {
                    tauri::WindowEvent::CloseRequested { api, .. } => {
                        let prevent_close = window_close_drain_or_force(
                            window.state::<code::state::CodeState>().inner(),
                            window.state::<terminal::TerminalRegistry>().inner(),
                            window.state::<preview::PreviewStore>().inner(),
                            &close_requested,
                        );
                        if prevent_close {
                            api.prevent_close();
                        }
                    }
                    tauri::WindowEvent::Destroyed => {
                        let _ = preview::webview::close_when_main_closes(
                            window.state::<preview::PreviewStore>().inner(),
                        );
                    }
                    _ => {}
                }
            }
        })
        .manage(api::AppState::new())
        .manage(code::state::CodeState::with_parts(
            std::sync::Arc::new(code::execution::tools::HostSandboxRunner::detect()),
            None,
        ))
        .manage(terminal::TerminalRegistry::new())
        .manage(preview::PreviewStore::new())
        .invoke_handler(move |invoke: tauri::ipc::Invoke<tauri::Wry>| {
            // Only the main Redchats webview may invoke host commands; any
            // future secondary webview gets no access by default.
            if invoke.message.webview_ref().label() != "main" {
                invoke
                    .resolver
                    .reject("This webview has no access to Redchats commands.");
                return true;
            }
            commands(invoke)
        })
        .run(tauri::generate_context!())
        .expect("error while running Redchats desktop");
}
