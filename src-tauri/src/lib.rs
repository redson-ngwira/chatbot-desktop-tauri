mod api;
mod browser;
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
        browser::open_app_connection,
        code::changes::code_stage_write,
        code::changes::code_stage_edit,
        code::changes::code_stage_document,
        code::changes::code_changes,
        code::changes::code_review,
        code::changes::code_undo,
        code::changes::code_forget_edit,
        code::context::code_project_context,
        code::files::code_open_folder,
        code::files::code_root,
        code::files::code_list_files,
        code::files::code_read_file,
        code::files::code_read_document,
        code::file_finder::code_find_paths,
        code::files::code_search_files,
        code::git::code_git_status,
        terminal::terminal_start,
        terminal::terminal_write,
        terminal::terminal_resize,
        terminal::terminal_close,
        code::tools::code_tool,
        code::local_model::code_local_models,
        code::local_model::code_local_turn,
        code::local_model::code_cancel_local_turn,
        code::checks::code_check_capabilities,
        code::checks::code_cancel_check,
        preview::code_open_preview,
        preview::code_control_preview,
        preview::code_close_preview,
    ];
    tauri::Builder::default()
        .manage(api::AppState::new())
        .manage(code::CodeStore::default())
        .manage(code::local_model::LocalModelStore::default())
        .manage(terminal::TerminalStore::default())
        .manage(preview::PreviewStore::default())
        .on_window_event(preview::close_when_main_closes)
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
