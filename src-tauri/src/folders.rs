//! Native folder picker used by project source folders.

use tauri::command;

#[command]
pub async fn pick_folder(
    window: tauri::WebviewWindow,
) -> Result<Option<String>, String> {
    // Parented (`set_parent`) like the agent host pickers: on Linux
    // the `rfd` XDG-portal backend uses the parent identifier to
    // raise/transient the chooser above the app window, and the
    // chooser starts in the process cwd instead of "Recent"/home.
    // (The zenity fallback in rfd 0.15.4 ignores parent/directory;
    // that backend is only reached when no portal answers.)
    let mut dialog = rfd::AsyncFileDialog::new()
        .set_title("Choose a project source folder")
        .set_parent(&window);
    if let Ok(cwd) = std::env::current_dir() {
        dialog = dialog.set_directory(cwd);
    }
    let folder = dialog.pick_folder().await;
    Ok(folder.map(|handle| handle.path().to_string_lossy().to_string()))
}
