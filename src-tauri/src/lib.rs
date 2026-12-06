mod api;
mod browser;
mod clipboard;
mod code;
mod cookies;
mod folders;
mod preview;
mod terminal;

pub fn run() {
    let commands: fn(tauri::ipc::Invoke<tauri::Wry>) -> bool = tauri::generate_handler![
        api::commands::api_request,
        api::commands::cancel_request,
        api::commands::save_file,
        folders::pick_folder,
        clipboard::clipboard_files,
        browser::open_app_connection,
        browser::open_google_sign_in,
        code::changes::code_stage_document,
        code::changes::code_changes,
        code::changes::code_review,
        code::changes::code_undo,
        code::changes::code_forget_edit,
        code::context::code_project_context,
        code::files::code_open_folder,
        code::files::code_root,
        code::projects::code_projects,
        code::projects::code_reopen_project,
        code::files::code_list_files,
        code::files::code_read_file,
        code::files::code_read_document,
        code::file_finder::code_find_paths,
        code::files::code_search_files,
        code::search::code_project_matches,
        code::git::code_git_status,
        code::git::actions::code_git_action,
        code::git::pull_request::code_pull_request_context,
        code::git::pull_request::code_open_pull_request,
        code::worktrees::code_worktrees,
        code::worktrees::code_switch_worktree,
        terminal::terminal_start,
        terminal::terminal_write,
        terminal::terminal_resize,
        terminal::terminal_close,
        code::execution::code_begin_run,
        code::execution::code_prepare_tool,
        code::execution::code_execute_tool,
        code::execution::code_end_run,
        code::local_model::code_local_models,
        code::local_model::code_local_turn,
        code::local_model::code_cancel_local_turn,
        code::checks::code_execution_capabilities,
        preview::code_open_preview,
        preview::code_control_preview,
        preview::code_inspect_preview,
        preview::code_close_preview,
    ];
    tauri::Builder::default()
        .manage(api::AppState::new())
        .manage(code::CodeStore::default())
        .manage(code::local_model::LocalModelStore::default())
        .manage(terminal::TerminalStore::default())
        .manage(preview::PreviewStore::default())
        .on_window_event(preview::close_when_main_closes)
        .on_window_event(terminal::close_when_main_closes)
        .invoke_handler(move |invoke: tauri::ipc::Invoke<tauri::Wry>| {
            // Third-party project pages are rendered in a separate native webview.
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
