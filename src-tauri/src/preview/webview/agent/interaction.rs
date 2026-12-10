use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use redchats_agent_core::session::turn_loop::TurnCancel;
use serde::Deserialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager};

use super::{NavigationGrant, PreviewStore, evaluate, granted_preview, origin_of};

const MAX_ACTION_ATTEMPTS: u8 = 6;

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "lowercase", deny_unknown_fields)]
enum Action {
    Click { snapshot: u64, element: u8 },
    Type { snapshot: u64, element: u8, text: String },
    Navigate { snapshot: u64, path: String },
    Reload { snapshot: u64 },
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
        .map_err(|_| "Use click, type, navigate, or reload with a fresh browser snapshot.")?;
    let store = app.state::<PreviewStore>();
    match &action {
        Action::Navigate { snapshot, path } => {
            return navigate(app, &store, conversation, *snapshot, Some(path), cancel);
        }
        Action::Reload { snapshot } => {
            return navigate(app, &store, conversation, *snapshot, None, cancel);
        }
        _ => {}
    }
    let (name, snapshot, element, text) = match &action {
        Action::Click { snapshot, element } => ("click", *snapshot, *element, None),
        Action::Type { snapshot, element, text } => {
            if text.is_empty() || dialog_text(text) != *text {
                return Err("Enter up to 200 characters of single-line test text.".into());
            }
            ("type", *snapshot, *element, Some(text.as_str()))
        }
        Action::Navigate { .. } | Action::Reload { .. } => unreachable!("handled before element actions"),
    };
    if !(1..=24).contains(&element) {
        return Err("Choose an element number from a fresh browser inspection.".into());
    }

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
    super::approval::confirm(app, &store, conversation, origin, action_description, cancel, || {
        granted_preview(&store, conversation).is_ok_and(|(current, active)| {
            Arc::ptr_eq(&current, &session) && active.expires == grant.expires && active.snapshot.is_none()
        })
    })?;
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

fn navigate(
    app: &AppHandle, store: &PreviewStore, conversation: &str,
    snapshot: u64, path: Option<&str>, cancel: &TurnCancel,
) -> Result<String, String> {
    let (session, original) = granted_preview(store, conversation)?;
    if original.snapshot != Some(snapshot) {
        return Err("The browser snapshot expired. Inspect the page again.".into());
    }
    let target = if let Some(path) = path {
        if !path.starts_with('/') || path.starts_with("//") || path.contains(['\\', '?', '#'])
            || path.len() > 512 || path.chars().any(char::is_control)
        {
            return Err("Provide a local path such as /dashboard on the shared preview origin.".into());
        }
        let url = original.url.join(path).map_err(|_| "The local route is invalid.")?;
        if url.origin() != original.url.origin() {
            return Err("Navigation must stay on the shared preview origin.".into());
        }
        url
    } else {
        original.url.clone()
    };
    {
        let mut state = session.state.lock().map_err(|_| "Browser state is unavailable.")?;
        let active = state.agent_inspection.as_mut()
            .filter(|active| active.expires == original.expires && active.snapshot == Some(snapshot))
            .ok_or("The preview changed. Inspect the page again.")?;
        if active.action_attempts >= MAX_ACTION_ATTEMPTS {
            return Err("This preview grant reached its action limit. Renew access in Browser.".into());
        }
        active.action_attempts += 1;
        active.snapshot = None;
    }
    let description = match path {
        Some(_) => format!("Open the local route {}?", target.path()),
        None => "Reload the current local preview?".into(),
    };
    super::approval::confirm(app, store, conversation, origin_of(&target), description, cancel, || {
        granted_preview(store, conversation).is_ok_and(|(current, grant)| {
            Arc::ptr_eq(&current, &session) && grant.expires == original.expires && grant.snapshot.is_none()
        })
    })?;
    let (current, mut grant) = granted_preview(store, conversation)?;
    if cancel.is_cancelled() || !Arc::ptr_eq(&current, &session) || grant.expires != original.expires {
        return Err("The browser changed before navigation started.".into());
    }
    grant.url = target.clone();
    let expires = grant.expires;
    let until = std::time::Instant::now() + Duration::from_secs(8);
    {
        let mut state = session.state.lock().map_err(|_| "Browser state is unavailable.")?;
        if !state.visible || state.agent_inspection.as_ref().is_none_or(|active| active.expires != expires) {
            return Err("The browser changed before navigation started.".into());
        }
        state.agent_inspection = None;
        state.agent_navigation = Some(NavigationGrant { grant, until });
    }
    let result = if path.is_some() {
        session.webview.navigate(target.clone())
    } else {
        session.webview.reload()
    };
    let outcome = match result {
        Err(_) => Err("The browser refused the navigation.".into()),
        Ok(()) => loop {
            if cancel.is_cancelled() || std::time::Instant::now() >= until {
                break Err("The approved page did not finish loading. Check Browser and inspect again.".into());
            }
            if granted_preview(store, conversation).is_ok_and(|(current, grant)| {
                Arc::ptr_eq(&current, &session) && grant.url == target
            }) {
                break Ok(format!("Loaded {}. Inspect the new page to verify the result.", target.path()));
            }
            std::thread::sleep(Duration::from_millis(120));
        },
    };
    if let Ok(mut state) = session.state.lock() {
        state.agent_navigation = None;
    }
    outcome
}

fn dialog_text(text: &str) -> String {
    text.chars()
        .filter(|ch| !ch.is_control() && !matches!(ch, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}'))
        .take(200)
        .collect()
}
