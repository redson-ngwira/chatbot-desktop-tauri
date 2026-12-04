use serde::Serialize;

#[derive(Serialize)]
pub struct ClipboardFile {
    name: String,
    data: String,
}

#[tauri::command]
pub async fn clipboard_files(app: tauri::AppHandle) -> Result<Vec<ClipboardFile>, String> {
    #[cfg(target_os = "linux")]
    {
        linux::read(app).await
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = app;
        Ok(Vec::new())
    }
}

#[cfg(target_os = "linux")]
mod linux {
    use super::ClipboardFile;
    use base64::{Engine, engine::general_purpose::STANDARD};
    use gtk::gdk;
    use std::{fs, io::Read, time::Duration};
    use tauri::Manager;
    use tokio::sync::oneshot;

    const MAX_FILES: usize = 20;
    const MAX_FILE_BYTES: u64 = 8 * 1024 * 1024;
    const MAX_TOTAL_BYTES: u64 = 16 * 1024 * 1024;

    pub(super) async fn read(app: tauri::AppHandle) -> Result<Vec<ClipboardFile>, String> {
        if !app
            .get_webview_window("main")
            .is_some_and(|window| window.is_focused().unwrap_or(false))
        {
            return Ok(Vec::new());
        }
        let (send, receive) = oneshot::channel();
        app.run_on_main_thread(move || {
            let clipboard = gtk::Clipboard::get(&gdk::SELECTION_CLIPBOARD);
            let uri_list = gdk::Atom::intern("text/uri-list");
            clipboard.request_contents(&uri_list, move |clipboard, data| {
                let uris: Vec<String> = data.uris().iter().map(ToString::to_string).collect();
                if !uris.is_empty() {
                    let _ = send.send(uris);
                    return;
                }
                let copied_files = gdk::Atom::intern("x-special/gnome-copied-files");
                clipboard.request_contents(&copied_files, move |_, data| {
                    let uris = if (1..65536).contains(&data.length()) {
                        String::from_utf8_lossy(&data.data())
                            .lines()
                            .skip(1)
                            .take(MAX_FILES + 1)
                            .map(str::to_owned)
                            .collect()
                    } else {
                        Vec::new()
                    };
                    let _ = send.send(uris);
                });
            });
        })
        .map_err(|error| error.to_string())?;
        let uris = tokio::time::timeout(Duration::from_secs(3), receive)
            .await
            .map_err(|_| "Clipboard access timed out.")?
            .map_err(|_| "Clipboard is unavailable.")?;
        tauri::async_runtime::spawn_blocking(move || files(uris))
            .await
            .map_err(|error| error.to_string())?
    }

    fn files(uris: Vec<String>) -> Result<Vec<ClipboardFile>, String> {
        if uris.len() > MAX_FILES {
            return Err("Copy up to 20 files at a time.".into());
        }
        let mut output = Vec::new();
        let mut total = 0;
        for uri in uris {
            let path = reqwest::Url::parse(&uri)
                .ok()
                .and_then(|url| url.to_file_path().ok())
                .ok_or("Only copied local files can be attached.")?;
            let name = path
                .file_name()
                .and_then(|name| name.to_str())
                .ok_or("Copied file has no valid name.")?;
            // Open nonblocking so a replaced file cannot block on a FIFO.
            use std::os::unix::fs::OpenOptionsExt;
            let file = fs::OpenOptions::new()
                .read(true)
                .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
                .open(&path)
                .map_err(|_| format!("Could not open {name}."))?;
            let metadata = file
                .metadata()
                .map_err(|_| format!("Could not inspect {name}."))?;
            if !metadata.is_file() {
                return Err("Copy files individually to attach them.".into());
            }
            let remaining = MAX_FILE_BYTES.min(MAX_TOTAL_BYTES - total);
            if metadata.len() > remaining {
                return Err("Copied files must be under 8 MB each and 16 MB per paste.".into());
            }
            let mut bytes = Vec::new();
            file.take(remaining + 1)
                .read_to_end(&mut bytes)
                .map_err(|_| format!("Could not read {name}."))?;
            if bytes.len() as u64 > remaining {
                return Err("Copied files must be under 8 MB each and 16 MB per paste.".into());
            }
            total += bytes.len() as u64;
            output.push(ClipboardFile {
                name: name.to_owned(),
                data: STANDARD.encode(bytes),
            });
        }
        Ok(output)
    }
}
