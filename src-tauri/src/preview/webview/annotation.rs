use super::state::PreviewStore;
use crate::preview::{PickPayload, RawPick, origin_of, validate_pick_payload};
use std::{path::Path, sync::mpsc, time::Duration};

const SCRIPT: &str = include_str!("annotation.js");

pub(crate) async fn poll_annotation(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
    url: &str,
    active: bool,
    token: String,
) -> Result<Option<PickPayload>, String> {
    let session = store
        .session_for(owner, project)
        .map_err(|error| error.to_string())?;
    let url = url.to_owned();
    tauri::async_runtime::spawn_blocking(move || {
        let current = session
            .webview
            .url()
            .map_err(|_| "The page is unavailable.")?;
        if !matches!(current.scheme(), "http" | "https") || (active && current.as_str() != url) {
            return Err("The preview changed. Try Annotate on the current page.".into());
        }
        let expected = serde_json::to_string(&url).map_err(|error| error.to_string())?;
        let token = serde_json::to_string(&token).map_err(|error| error.to_string())?;
        let script = format!("({SCRIPT})({expected},{active},{token})");
        if !active {
            return session
                .webview
                .eval(script)
                .map(|_| None)
                .map_err(|error| error.to_string());
        }
        let (tx, rx) = mpsc::sync_channel(1);
        session
            .webview
            .eval_with_callback(script, move |data| {
                let _ = tx.send(data);
            })
            .map_err(|error| error.to_string())?;
        let raw = rx
            .recv_timeout(Duration::from_secs(2))
            .map_err(|_| "The preview did not answer.")?;
        if raw.len() > 4096 || session.webview.url().ok().as_ref() != Some(&current) {
            return Err("The preview changed or returned an invalid element.".into());
        }
        let pick = serde_json::from_str::<Option<RawPick>>(&raw)
            .map_err(|_| "Could not read the selected element.")?;
        pick.as_ref()
            .map(|pick| validate_pick_payload(pick, &origin_of(&current)))
            .transpose()
            .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}
