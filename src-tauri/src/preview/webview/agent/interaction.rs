use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use redchats_agent_core::session::turn_loop::TurnCancel;
use serde::Deserialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager};

use super::{PreviewStore, evaluate, granted_preview, origin_of};

const MAX_ACTION_ATTEMPTS: u8 = 6;

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "lowercase", deny_unknown_fields)]
enum Action {
    Click { snapshot: u64, element: u8 },
    Type { snapshot: u64, element: u8, text: String },
}

pub(crate) fn act_on_preview(
    app: &AppHandle,
    conversation: &str,
    arguments: &str,
    cancel: &TurnCancel,
) -> Result<String, String> {
    if arguments.len() > 4096 || cancel.is_cancelled() {
        return Err("Browser action was cancelled or exceeded its size limit.".into());
    }
    let action: Action = serde_json::from_str(arguments)
        .map_err(|_| "Use a click or type action with the snapshot and element number from inspection.")?;
    let (name, snapshot, element, text) = match &action {
        Action::Click { snapshot, element } => ("click", *snapshot, *element, None),
        Action::Type { snapshot, element, text } => {
            if text.is_empty() || dialog_text(text) != *text {
                return Err("Enter up to 200 characters of single-line test text.".into());
            }
            ("type", *snapshot, *element, Some(text.as_str()))
        }
    };
    if !(1..=24).contains(&element) {
        return Err("Choose an element number from a fresh browser inspection.".into());
    }

    let store = app.state::<PreviewStore>();
    let (session, grant) = granted_preview(&store, conversation)?;
    if grant.snapshot != Some(snapshot) {
        return Err("The browser snapshot expired. Inspect the page again.".into());
    }
    let stale = "The control changed or cannot be operated. Inspect the page again.";
    let request = |operation| json!({
        "operation": operation, "action": name, "snapshot": snapshot, "element": element,
    });
    let target = evaluate(&session, &grant, &request("describe"))?;
    let label = target.get("name").and_then(Value::as_str).map(dialog_text).filter(|label| !label.is_empty())
        .ok_or(stale)?;
    {
        let mut state = session.state.lock().map_err(|_| stale)?;
        let active = state.agent_inspection.as_mut()
            .filter(|active| active.expires == grant.expires && active.snapshot == Some(snapshot))
            .ok_or(stale)?;
        if active.action_attempts >= MAX_ACTION_ATTEMPTS {
            return Err("This preview grant reached its action limit. Renew access in the Browser toolbar.".into());
        }
        active.action_attempts += 1;
        active.snapshot = None;
    }
    if cancel.is_cancelled() {
        return Err("The browser action was cancelled.".into());
    }
    let origin = origin_of(&grant.url);
    let action_description = match text {
        Some(text) => format!("Replace text in “{label}” with “{}”?", dialog_text(text)),
        None => format!("Click “{label}”?"),
    };
    let mut dialog = rfd::MessageDialog::new()
        .set_title("Allow Agent browser action?")
        .set_description(format!("{action_description}\n\nPreview: {origin}"))
        .set_buttons(rfd::MessageButtons::YesNo);
    if let Some(window) = app.get_webview_window("main") {
        dialog = dialog.set_parent(&window);
    }
    if dialog.show() != rfd::MessageDialogResult::Yes {
        return Err("The user declined this browser action.".into());
    }
    let (current, confirmed) = granted_preview(&store, conversation)?;
    if cancel.is_cancelled() || !Arc::ptr_eq(&current, &session) || grant.expires != confirmed.expires
        || confirmed.snapshot.is_some()
    {
        return Err("The browser action was cancelled or the approved preview changed.".into());
    }
    let deadline = SystemTime::now().duration_since(UNIX_EPOCH)
        .map_err(|_| "The system clock is unavailable.")? + Duration::from_secs(2);
    let mut apply = request("apply");
    apply["label"] = target["name"].clone();
    apply["text"] = json!(text);
    apply["deadline"] = json!(deadline.as_millis() as u64);
    let result = evaluate(&session, &grant, &apply)?;
    if result.get("applied") != Some(&Value::Bool(true)) {
        return Err(stale.into());
    }
    Ok(format!("The approved {name} action ran on “{label}”. Inspect the page to verify the effect."))
}

fn dialog_text(text: &str) -> String {
    text.chars()
        .filter(|ch| !ch.is_control() && !matches!(ch, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}'))
        .take(200)
        .collect()
}
