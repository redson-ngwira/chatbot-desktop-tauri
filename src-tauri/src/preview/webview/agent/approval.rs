//! One in-app confirmation for a single browser action.

use std::sync::{atomic::{AtomicU64, Ordering}, mpsc};
use std::time::{Duration, Instant};

use redchats_agent_core::session::turn_loop::TurnCancel;
use serde::Serialize;
use tauri::{AppHandle, Emitter, State, Webview};

use super::PreviewStore;

const APPROVAL_CHANGED: &str = "code:browser-action-approval";
static NEXT_REQUEST: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BrowserApproval {
    id: u64,
    session_id: String,
    origin: String,
    description: String,
}

pub(in crate::preview::webview) struct PendingApproval {
    request: BrowserApproval,
    decide: mpsc::SyncSender<bool>,
}

pub(crate) fn confirm(
    app: &AppHandle,
    store: &PreviewStore,
    conversation: &str,
    origin: String,
    description: String,
    cancel: &TurnCancel,
    still_granted: impl Fn() -> bool,
) -> Result<(), String> {
    let (decide, decision) = mpsc::sync_channel(1);
    let id = NEXT_REQUEST.fetch_add(1, Ordering::Relaxed);
    {
        let mut pending = store.approval.lock().map_err(|_| "Browser approval is unavailable.")?;
        if pending.is_some() {
            return Err("Another browser action is already waiting for approval.".into());
        }
        *pending = Some(PendingApproval {
            request: BrowserApproval { id, session_id: conversation.to_owned(), origin, description },
            decide,
        });
    }
    let result = if app.emit_to("main", APPROVAL_CHANGED, ()).is_err() {
        Err("Could not show the browser action approval.".into())
    } else {
        let deadline = Instant::now() + Duration::from_secs(60);
        loop {
            if cancel.is_cancelled() || !still_granted() {
                break Err("Browser action stopped because access was withdrawn.".into());
            }
            if Instant::now() >= deadline {
                break Err("Browser action approval expired.".into());
            }
            match decision.recv_timeout(Duration::from_millis(250)) {
                Ok(true) => break Ok(()),
                Ok(false) => break Err("The user declined this browser action.".into()),
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => break Err("Browser action approval ended.".into()),
            }
        }
    };
    if let Ok(mut pending) = store.approval.lock()
        && pending.as_ref().is_some_and(|entry| entry.request.id == id)
    {
        *pending = None;
    }
    let _ = app.emit_to("main", APPROVAL_CHANGED, ());
    result
}

#[tauri::command]
pub(crate) fn code_browser_pending_approval(
    webview: Webview,
    store: State<'_, PreviewStore>,
) -> Result<Option<BrowserApproval>, String> {
    main_only(&webview)?;
    let pending = store.approval.lock().map_err(|_| "Browser approval is unavailable.")?;
    Ok(pending.as_ref().map(|entry| entry.request.clone()))
}

#[tauri::command]
pub(crate) fn code_decide_browser_action(
    webview: Webview,
    store: State<'_, PreviewStore>,
    id: u64,
    session_id: String,
    allow: bool,
) -> Result<(), String> {
    main_only(&webview)?;
    let pending = store.approval.lock().map_err(|_| "Browser approval is unavailable.")?;
    let entry = pending.as_ref()
        .filter(|entry| entry.request.id == id && entry.request.session_id == session_id)
        .ok_or("This browser action is no longer waiting for approval.")?;
    entry.decide.try_send(allow).map_err(|_| "This browser action already has a decision.".into())
}

fn main_only(webview: &Webview) -> Result<(), String> {
    if webview.label() == "main" {
        Ok(())
    } else {
        Err("Browser approvals are available in the main desktop window.".into())
    }
}
