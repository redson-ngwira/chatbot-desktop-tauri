mod api;
mod browser;
mod clipboard;
mod cookies;
mod folders;

pub fn run() {
    let commands: fn(tauri::ipc::Invoke<tauri::Wry>) -> bool = tauri::generate_handler![
        api::commands::api_request,
        api::commands::cancel_request,
        api::commands::save_file,
        folders::pick_folder,
        clipboard::clipboard_files,
        browser::open_app_connection,
        browser::open_google_sign_in,
    ];
    tauri::Builder::default()
        .manage(api::AppState::new())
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
