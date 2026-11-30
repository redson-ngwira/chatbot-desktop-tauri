//! Native folder picker used by project source folders.

use tauri::command;

#[command]
pub async fn pick_folder() -> Result<Option<String>, String> {
    let folder = rfd::AsyncFileDialog::new()
        .set_title("Choose a project source folder")
        .pick_folder()
        .await;
    Ok(folder.map(|handle| handle.path().to_string_lossy().to_string()))
}
