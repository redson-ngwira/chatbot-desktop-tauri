use super::INSPECT_SCRIPT;
use super::console::HISTORY_PROBE_SCRIPT;
use super::state::{PreviewEvent, PreviewPhase, PreviewStatusDto, PreviewStore};
use super::window::window_error;
use crate::preview::{
    InspectReport, MAX_REPORT_BYTES, PreviewError, RawPageReport, classify_manual_navigation,
    enrich_with_host_size, origin_of, path_pin, validate_report,
};
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::sync::mpsc;
use std::time::{Duration, Instant};
use tauri::WindowEvent;

const INSPECT_TIMEOUT: Duration = Duration::from_secs(4);

/// Logical size of the embedded child from its current bounds
/// (physical sizes pass through as-is; the mismatch diagnostic in
/// the report flags any scale divergence).
fn host_logical_size(webview: &tauri::Webview) -> (Option<f64>, Option<f64>) {
    match webview.bounds() {
        Ok(rect) => match rect.size {
            tauri::Size::Logical(size) => (Some(size.width), Some(size.height)),
            tauri::Size::Physical(size) => (
                Some(f64::from(size.width)),
                Some(f64::from(size.height)),
            ),
        },
        Err(_) => (None, None),
    }
}

/// Best-effort history probe for `code_preview_status`. Short
/// timeout: status polls must never stall the pane. On timeout the
/// caller falls back to phase-based capability.
#[derive(serde::Deserialize)]
struct HistoryProbe {
    back: bool,
    entries: u32,
}

fn probe_history(webview: &tauri::Webview) -> Option<HistoryProbe> {
    let (sender, receiver) = mpsc::channel::<String>();
    webview
        .eval_with_callback(HISTORY_PROBE_SCRIPT, move |r| {
            let _ = sender.send(r);
        })
        .ok()?;
    let raw = receiver.recv_timeout(Duration::from_millis(350)).ok()?;
    serde_json::from_str(&raw).ok()
}
static INSPECT_NONCE: AtomicU64 = AtomicU64::new(0);

/// Beacon fallback probe: reload the page with
/// `#inspect=<nonce>.<port>`; the init-script responder runs the
/// fixed probe on load and POSTs `{nonce, report}` to a loopback
/// listener. Page-load JS runs even when the webview is occluded
/// (unlike eval-with-callback under WebKit throttling). Returns
/// the report JSON string, same shape as the eval result.
fn inspect_via_beacon(
    session: &super::state::PreviewSession,
    pinned_url: &url::Url,
) -> Result<String, PreviewError> {
    let nonce = INSPECT_NONCE.fetch_add(1, Ordering::Relaxed) + 1;
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|e| PreviewError::Window(format!("inspect beacon listen: {e}")))?;
    let port = listener
        .local_addr()
        .map_err(|e| PreviewError::Window(format!("inspect beacon addr: {e}")))?
        .port();
    listener
        .set_nonblocking(true)
        .map_err(|e| PreviewError::Window(format!("inspect beacon mode: {e}")))?;
    let mut url = pinned_url.clone();
    url.set_fragment(Some(&format!("inspect={nonce}.{port}")));
    session.webview.navigate(url).map_err(window_error)?;
    let deadline = Instant::now() + Duration::from_secs(8);
    loop {
        match listener.accept() {
            Ok((mut stream, _)) => {
                let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                if let Some(report) = read_beacon_request(&mut stream, nonce) {
                    let _ = stream.write_all(
                        b"HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                    );
                    return Ok(report);
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                if Instant::now() >= deadline {
                    return Err(PreviewError::InspectTimeout);
                }
                std::thread::sleep(Duration::from_millis(50));
            }
            Err(e) => {
                return Err(PreviewError::Window(format!(
                    "inspect beacon accept: {e}"
                )))
            }
        }
    }
}

/// Read one HTTP POST (headers + Content-Length body) and, when the
/// nonce matches ours, return the report re-serialized as JSON.
fn read_beacon_request(stream: &mut std::net::TcpStream, nonce: u64) -> Option<String> {
    let mut buf: Vec<u8> = Vec::new();
    let mut chunk = [0u8; 4096];
    let header_end = loop {
        match stream.read(&mut chunk) {
            Ok(0) => return None,
            Ok(n) => {
                buf.extend_from_slice(&chunk[..n]);
                if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                    break pos + 4;
                }
                if buf.len() > 64 * 1024 {
                    return None;
                }
            }
            Err(_) => return None,
        }
    };
    let headers = String::from_utf8_lossy(&buf[..header_end]).to_lowercase();
    let content_length: usize = headers
        .lines()
        .find_map(|l| l.strip_prefix("content-length:"))
        .and_then(|v| v.trim().parse().ok())?;
    while buf.len() < header_end + content_length {
        match stream.read(&mut chunk) {
            Ok(0) => return None,
            Ok(n) => buf.extend_from_slice(&chunk[..n]),
            Err(_) => return None,
        }
    }
    let value: serde_json::Value =
        serde_json::from_slice(&buf[header_end..header_end + content_length]).ok()?;
    if value.get("nonce").and_then(serde_json::Value::as_str) != Some(&nonce.to_string()) {
        return None;
    }
    if value.get("error").and_then(serde_json::Value::as_str).is_some() {
        return None;
    }
    let report = value.get("report")?;
    serde_json::to_string(report).ok()
}

/// Pull-based inspection (eng-12a layer 5): pin URL → fixed probe
/// with 4 s timeout → 16 KiB cap → strict decode → semantic
/// validation → re-pin URL + session identity → host size check.
pub fn inspect_preview(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
) -> Result<InspectReport, PreviewError> {
    let session = store.session_for(owner, project)?;
    let pinned_url = session.webview.url().map_err(window_error)?;
    classify_manual_navigation(&pinned_url).map_err(PreviewError::Blocked)?;
    // Manual browsing is not origin-locked: pin to the CURRENT
    // origin for this inspection (re-pinned below after the probe).
    let pinned_origin = origin_of(&pinned_url);
    let pinned_path = path_pin(&pinned_url);
    // Occluded/background webviews defer eval execution (WebKit
    // throttling): the callback may not fire until the window is
    // raised. Focus first and retry the eval; if that still does
    // not answer (e.g. headless/no-WM environments), fall back to
    // the navigation-triggered beacon probe, whose page-load JS
    // runs regardless of visibility. A deferred script from a
    // timed-out attempt fires into a dropped receiver — harmless.
    let raise = |webview: &tauri::Webview| {
        let _ = webview.show();
        let _ = webview.set_focus();
    };
    raise(&session.webview);
    let mut result = None;
    for attempt in 0..2 {
        let (sender, receiver) = mpsc::channel::<String>();
        session
            .webview
            .eval_with_callback(INSPECT_SCRIPT, move |r| {
                let _ = sender.send(r);
            })
            .map_err(window_error)?;
        match receiver.recv_timeout(INSPECT_TIMEOUT) {
            Ok(r) => {
                result = Some(r);
                break;
            }
            Err(_) if attempt < 1 => raise(&session.webview),
            Err(_) => {}
        }
    }
    let result = match result {
        Some(r) => r,
        None => inspect_via_beacon(&session, &pinned_url)?,
    };
    if result.len() > MAX_REPORT_BYTES {
        return Err(PreviewError::Oversize(result.len()));
    }
    let raw: RawPageReport = serde_json::from_str(&result)
        .map_err(|_| PreviewError::InvalidReport("report is unparseable"))?;
    let page = validate_report(&raw, &pinned_origin, &pinned_path)?;
    let mut repinned = session.webview.url().map_err(window_error)?;
    let mut pinned_cmp = pinned_url.clone();
    // The beacon fallback navigates with an #inspect= fragment;
    // fragments never reach the server, so compare without them.
    repinned.set_fragment(None);
    pinned_cmp.set_fragment(None);
    if repinned != pinned_cmp {
        return Err(PreviewError::InvalidReport(
            "page changed during inspection; inspect again",
        ));
    }
    // Session identity re-check after the await (eng-12a ordering).
    let current = store.session_for(owner, project)?;
    if !Arc::ptr_eq(&current, &session) {
        return Err(PreviewError::InvalidReport(
            "preview changed during inspection",
        ));
    }
    let (host_width, host_height) = host_logical_size(&session.webview);
    Ok(enrich_with_host_size(
        &pinned_origin,
        &pinned_path,
        page,
        host_width,
        host_height,
    ))
}
/// Close the caller's preview. Foreign sessions are refused, never
/// closed. Returns whether a preview was open.
pub fn close_preview(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
) -> Result<bool, PreviewError> {
    let session = match store.session_for(owner, project) {
        Ok(session) => session,
        Err(PreviewError::NoSession) => return Ok(false),
        Err(error) => return Err(error),
    };
    let _ = store.take();
    {
        let mut guard = session.state.lock().expect("preview state lock poisoned");
        guard.push(PreviewEvent::Closed);
    }
    session.webview.close().map_err(window_error)?;
    Ok(true)
}
/// RP-F10 host seam (sibling wires `on_window_event` Destroyed):
/// destroys any open preview when the main window goes away.
pub fn close_when_main_closes(store: &PreviewStore) -> bool {
    match store.take() {
        Some(session) => {
            let _ = session.webview.close();
            true
        }
        None => false,
    }
}
/// Pane status poll (`code_preview_status`): current URL (live from
/// the webview, falling back to the last loaded address), title,
/// loading phase, history capability (350 ms probe, phase-based
/// fallback), blocked reason, and host bounds size.
pub fn status(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
) -> Result<Option<PreviewStatusDto>, PreviewError> {
    let session = match store.session_for(owner, project) {
        Ok(session) => session,
        Err(PreviewError::NoSession) => return Ok(None),
        Err(error) => return Err(error),
    };
    let (host_width, host_height) = host_logical_size(&session.webview);
    let live_url = session.webview.url().ok().map(|u| u.to_string());
    let (phase, address, current_url, title, blocked_reason) = {
        let guard = session.state.lock().expect("preview state lock poisoned");
        (
            guard.phase.clone(),
            guard.address.clone(),
            guard.current_url.clone(),
            guard.title.clone(),
            guard.blocked_reason,
        )
    };
    let loaded = phase == PreviewPhase::Loaded;
    let (can_go_back, history_length) = match probe_history(&session.webview) {
        Some(probe) => (probe.back, probe.entries),
        None => (loaded, 0),
    };
    let inspection_conversation = {
        let mut guard = session.state.lock().expect("preview state lock poisoned");
        if history_length > 0 {
            guard.history_length = history_length;
        }
        guard.agent_inspection.as_ref()
            .and_then(|grant| grant.active_conversation(&guard, live_url.as_deref()))
            .map(str::to_owned)
    };
    Ok(Some(PreviewStatusDto {
        id: session.id.clone(),
        phase: phase.clone(),
        origin: session.origin.clone(),
        url: live_url.or(current_url).or(address.clone()),
        address,
        title,
        loading: phase == PreviewPhase::Loading,
        can_go_back,
        can_go_forward: false,
        history_length,
        blocked_reason,
        host_width,
        host_height,
        inspection_conversation,
    }))
}
/// Drain queued pane events (bounded 128, drop-oldest).
pub fn drain_events(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
) -> Result<Vec<PreviewEvent>, PreviewError> {
    let session = store.session_for(owner, project)?;
    let mut guard = session.state.lock().expect("preview state lock poisoned");
    Ok(guard.events.drain(..).collect())
}
/// Window-event helper for the sibling's RP-F10 wiring: returns
/// `true` when `event` is the main window being destroyed.
pub fn is_main_destroyed(label: &str, event: &WindowEvent) -> bool {
    label == "main" && matches!(event, WindowEvent::Destroyed)
}
