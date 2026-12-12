mod api;
mod browser;
mod clipboard;
/// Agent-mode host backend (rebuilt 2026-12-08 from the deleted
/// pre-rebuild `code/` tree; backup kept outside the repo).
/// `pub` (like `preview`/`terminal` below) so host integration tests
/// can drive the agent state below the Tauri seam, headless.
pub mod agent;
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

    #[tauri::command]
    pub fn terminal_poll_output(
        state: State<'_, crate::terminal::TerminalRegistry>,
        owner: String,
        project: String,
        session_id: String,
        max_chunks: Option<usize>,
    ) -> Result<crate::terminal::TerminalPollDto, String> {
        crate::terminal::terminal_poll_output(
            &state,
            &owner,
            Path::new(&project),
            &session_id,
            max_chunks,
        )
    }

    // --- Preview registration bodies (delegate to sibling fns) ---

    /// Async: `Window::add_child` must not run in a sync command
    /// (Tauri multiwebview docs). Bounds are logical pixels rel. to
    /// the main window client area; omitted parks the child hidden.
    #[tauri::command]
    #[allow(clippy::too_many_arguments)] // Tauri command arg surface
    pub async fn code_open_preview(
        app: AppHandle,
        state: State<'_, crate::preview::PreviewStore>,
        owner: String,
        project: String,
        id: String,
        address: String,
        x: Option<f64>,
        y: Option<f64>,
        width: Option<f64>,
        height: Option<f64>,
        visible: Option<bool>,
    ) -> Result<crate::preview::PreviewOpenedDto, String> {
        let bounds = match (x, y, width, height) {
            (Some(x), Some(y), Some(width), Some(height)) => {
                Some((x, y, width, height, visible.unwrap_or(true)))
            }
            _ => None,
        };
        crate::preview::code_open_preview(
            &app,
            &state,
            &owner,
            Path::new(&project),
            &id,
            &address,
            bounds,
        )
    }

    #[tauri::command]
    pub fn code_preview_status(
        state: State<'_, crate::preview::PreviewStore>,
        owner: String,
        project: String,
    ) -> Result<Option<crate::preview::PreviewStatusDto>, String> {
        crate::preview::code_preview_status(&state, &owner, Path::new(&project))
    }

    #[tauri::command]
    pub async fn code_preview_annotation(
        webview: tauri::Webview,
        state: State<'_, crate::preview::PreviewStore>,
        owner: String,
        project: String,
        url: String,
        active: bool,
        token: String,
    ) -> Result<Option<crate::preview::PickPayload>, String> {
        if webview.label() != "main" || url.len() > 4096 || token.len() > 64 {
            return Err("Annotate must be opened in the main window.".into());
        }
        crate::preview::webview::annotation::poll_annotation(
            &state, &owner, Path::new(&project), &url, active, token,
        ).await
    }

    #[tauri::command]
    pub async fn code_allow_agent_inspection(
        webview: tauri::Webview,
        state: State<'_, crate::preview::PreviewStore>,
        owner: String,
        project: String,
        preview_id: String,
        expected_url: String,
        conversation: String,
        allowed: bool,
    ) -> Result<(), String> {
        if webview.label() != "main" || conversation.is_empty() || conversation.len() > 200 {
            return Err("Browser access must be set from the main Agent window.".into());
        }
        crate::preview::webview::set_agent_inspection(
            &state, &owner, Path::new(&project), &preview_id, &expected_url, conversation, allowed,
        )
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
    terminal: &terminal::TerminalRegistry,
    preview: &preview::PreviewStore,
    agent: &crate::agent::state::AgentState,
    close_requested: &std::sync::atomic::AtomicBool,
) -> bool {
    use std::sync::atomic::Ordering;
    if let Ok(Some(run_id)) = crate::agent::state::active_run_id(agent) {
        let _ = crate::agent::state::end_run(agent, &run_id);
    }
    if close_requested.swap(true, Ordering::SeqCst) {
        agent::observability::record("window close: forced shutdown");
        terminal.force_shutdown();
        let _ = preview::webview::close_when_main_closes(preview);
        false
    } else {
        agent::observability::record("window close: drain requested");
        terminal.begin_shutdown();
        let _ = preview::webview::close_when_main_closes(preview);
        true
    }
}

pub fn run() {
    // Bounded in-memory diagnostics ring only (512 records, each
    // truncated to 512 chars; no network, no tracing subscriber,
    // no redaction — see `agent::observability`). Idempotent and
    // infallible, so it can never block startup.
    agent::observability::init();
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
        // Spill pin (additive, F22/RP-U18; bridge B-U4 ports/spill.ts).
        // External-editor pin (additive, F21/RP-U23; bridge hostSeams.ts).
        // Proposals & journal review.
        // Versioning: git, PRs, worktrees (no create: P14 gate open).
        // Runs & tool execution.
        // Preview firm pins (4, sibling-owned delegates).
        host_commands::code_open_preview,
        host_commands::code_control_preview,
        host_commands::code_inspect_preview,
        host_commands::code_preview_status,
        host_commands::code_preview_annotation,
        host_commands::code_allow_agent_inspection,
        preview::webview::agent::approval::code_browser_pending_approval,
        preview::webview::agent::approval::code_decide_browser_action,
        preview::dev_server::code_dev_preview_status,
        preview::dev_server::code_stop_dev_preview,
        preview::dev_server::code_attach_dev_preview,
        host_commands::code_close_preview,
        // Terminal additive pins (5, sibling-owned delegates).
        host_commands::terminal_start,
        host_commands::terminal_write,
        host_commands::terminal_resize,
        host_commands::terminal_close,
        host_commands::terminal_list,
        host_commands::terminal_poll_output,
        // Agent backend (rebuilt): sessions, turns, files/git/search.
        agent::sessions::agent_list_sessions,
        agent::sessions::agent_create_session,
        agent::sessions::agent_session_messages,
        agent::sessions::agent_rename_session,
        agent::sessions::agent_clear_session_permissions,
        agent::sessions::agent_set_session_pinned,
        agent::sessions::agent_set_session_unread,
        agent::sessions::agent_fork_session,
        agent::sessions::agent_archive_session,
        agent::sessions::agent_delete_session,
        agent::sessions::agent_models,
        agent::turns::agent_send_message,
        agent::turns::agent_decide_approval,
        agent::turns::agent_cancel_turn,
        agent::queue::agent_queue_message,
        agent::queue::agent_queued_messages,
        agent::queue::agent_dequeue_queued,
        agent::checkpoints::agent_checkpoint_snapshot,
        agent::checkpoints::agent_checkpoint_list,
        agent::checkpoints::agent_checkpoint_restore,
        agent::checkpoints::agent_checkpoint_delete,
        agent::edit_undo::agent_edit_undo_status,
        agent::edit_undo::agent_undo_edit,
        agent::files::code_list_files,
        agent::files::code_list_directory,
        agent::files::code_read_file,
        agent::files::agent_read_source_match,
        agent::files::code_read_document,
        agent::files::code_changes,
        agent::search::code_find_paths,
        agent::search::code_search_files,
        agent::search::code_project_matches,
        agent::git::code_git_status,
        agent::git::code_git_action,
        agent::git::code_pull_request_context,
        agent::git::code_open_pull_request,
        agent::git::pull_requests::code_list_pull_requests,
        agent::git::pull_requests::code_browse_pull_request,
        agent::git::pull_requests::changes::code_create_pull_request,
        agent::git::pull_requests::changes::code_pull_request_details,
        agent::worktree_workers::code_review_worker_changes,
        agent::worktree_workers::code_apply_worker_changes,
        agent::worktree_workers::code_managed_worktrees,
        agent::host::code_worktrees,
        agent::host::code_switch_worktree,
        agent::host::code_root,
        agent::host::code_projects,
        agent::host::code_reopen_project,
        agent::host::code_open_folder,
        agent::repo_picker::code_pick_directory,
        agent::repo_picker::code_create_repo,
        agent::context_usage::agent_context_usage,
        agent::plugins::agent_plugin_list,
        agent::plugins::agent_plugin_remove,
        agent::plugins::agent_plugin_install_local,
        agent::plugins::agent_plugin_install_github,
        agent::plugins::marketplaces::agent_plugin_install_from_marketplace,
        agent::plugins::marketplaces::agent_marketplace_list,
        agent::plugins::marketplaces::agent_marketplace_import_github,
        agent::plugins::marketplaces::agent_marketplace_import_disk,
        agent::plugins::marketplaces::agent_marketplace_create,
        agent::host::code_open_file,
        agent::host::code_select_project,
        agent::host::code_forget_project,
        agent::catalog::code_project_context,
        agent::skill_catalog::agent_install_skill_folder,
        agent::catalog::code_execution_capabilities,
        agent::catalog::agent_settings_get,
        agent::catalog::agent_settings_set,
        agent::tickets::code_begin_run,
        agent::tickets::code_prepare_tool,
        agent::tickets::code_execute_tool,
        agent::tickets::code_end_run,
        agent::tickets::agent_execute_approved_shell,
        agent::browser::agent_browser_devices,
        agent::browser::agent_browser_navigate,
        agent::browser::agent_browser_screenshot,
        agent::browser::agent_browser_pick,
        agent::tickets::journal_cmds::code_stage_document,
        agent::tickets::journal_hunks::code_stage_hunks,
        agent::tickets::journal_cmds::code_review,
        agent::tickets::journal_cmds::code_undo,
        agent::tickets::journal_cmds::code_forget_edit,
        agent::plans::agent_plan_get,
        agent::plans::agent_plan_save,
        agent::mode_switch::agent_decide_mode_switch,
        agent::mode_switch::agent_mode_switch_preference_get,
        agent::mode_switch::agent_mode_switch_preference_set,
        agent::approvals::agent_pending_approval,
        agent::approvals::agent_clear_pending_approval,
        agent::ide::agent_open_in_editor,
        agent::host::agent_current_dir,
        agent::worktree_create::code_worktree_create,
        agent::canvas::agent_canvas_list,
        agent::canvas::agent_canvas_read_home,
        agent::canvas::agent_canvas_data_read,
        agent::canvas::agent_canvas_data_write,
        agent::home_layout::agent_home_init,
        agent::spill::code_read_spill,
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
                            window.state::<terminal::TerminalRegistry>().inner(),
                            window.state::<preview::PreviewStore>().inner(),
                            window.state::<agent::state::AgentState>().inner(),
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
        .setup(|app| {
            use tauri::Manager;
            // Durable agent state by default: sessions and Always
            // grants live under the app-data dir unless the env vars
            // override them (see `AgentState::with_data_dir`).
            let data_dir = app.path().app_data_dir()?;
            app.manage(agent::state::AgentState::with_data_dir(data_dir));
            Ok(())
        })
        .manage(terminal::TerminalRegistry::new())
        .manage(preview::PreviewStore::new())
        .manage(preview::dev_server::DevServers::default())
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
