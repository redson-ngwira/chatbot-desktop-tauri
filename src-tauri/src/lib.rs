mod api;
mod browser;
mod code;
mod cookies;
mod folders;
mod terminal;

pub fn run() {
    tauri::Builder::default()
        .manage(api::AppState::new())
        .manage(code::CodeStore::default())
        .manage(code::local_model::LocalModelStore::default())
        .manage(terminal::TerminalStore::default())
        .invoke_handler(tauri::generate_handler![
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running Redchats desktop");
}
