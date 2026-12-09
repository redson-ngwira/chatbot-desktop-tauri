/// Fixed console-capture ring installed before page scripts on every
/// page the manual pane visits (eng-12a improvement 1: errors only,
/// truncated, pulled by the probe — never streamed to the host).
/// Manual browsing is unrestricted, so there is no origin gate; the
/// `__redchatsLockedOrigin` global is informational only.
pub fn console_init_script(locked_origin: &str) -> String {
    let origin_json = serde_json::to_string(locked_origin).unwrap_or_else(|_| "\"\"".into());
    format!(
        "window.__redchatsLockedOrigin = {origin_json};\n{CONSOLE_RING_JS}\n{}",
        INSPECT_RESPONDER_JS.replace("__INSPECT_PROBE__", super::INSPECT_SCRIPT)
    )
}

/// Beacon responder for the inspect fallback: when the page is
/// (re)loaded with `#inspect=<nonce>.<port>`, run the fixed probe
/// and POST the report to the host's loopback listener. Page-load
/// JS runs even when the webview is occluded (unlike
/// eval-with-callback), so this path works headless/occluded.
const INSPECT_RESPONDER_JS: &str = r#"
(() => {
  const run = () => {
    const h = window.location.hash;
    if (!h.startsWith('#inspect=')) return;
    const spec = h.slice('#inspect='.length);
    const dot = spec.lastIndexOf('.');
    if (dot < 1) return;
    const nonce = spec.slice(0, dot), port = spec.slice(dot + 1);
    let payload;
    try { payload = { nonce, report: __INSPECT_PROBE__ }; }
    catch (e) { payload = { nonce, error: String(e) }; }
    try {
      fetch('http://127.0.0.1:' + port + '/inspect', { method: 'POST', body: JSON.stringify(payload) }).catch(() => {});
    } catch (e) {}
  };
  if (document.readyState === 'complete') run();
  else window.addEventListener('load', run);
  // Host also triggers via same-document hash navigation (no reload).
  window.addEventListener('hashchange', run);
})();
"#;
const CONSOLE_RING_JS: &str = r#"
(() => {
  if (window.__redchatsConsoleCapture) return;
  const MAX = 50, MAX_MSG = 256, entries = [];
  let total = 0, dropped = 0;
  const push = (level, message) => { total += 1; entries.push({ level, message: String(message == null ? "" : message).slice(0, MAX_MSG) }); if (entries.length > MAX) { entries.shift(); dropped += 1; } };
  window.addEventListener("error", (e) => push("error", e.message || "error"), true);
  window.addEventListener("unhandledrejection", (e) => push("unhandledrejection", e.reason && e.reason.message ? e.reason.message : "unhandled rejection"), true);
  const originalError = console.error.bind(console);
  console.error = (...args) => { push("error", args.map((a) => { try { return typeof a === "string" ? a : String(a); } catch { return ""; } }).join(" ")); originalError(...args); };
  window.__redchatsConsoleCapture = { entries, get total() { return total; }, get dropped() { return dropped; } };
})();
"#;

/// Host-fixed overlay scripts for the DeviceBar toggles (no caller
/// interpolation — the action carries only the on/off boolean).
pub const XRAY_ON_SCRIPT: &str = r#"
(() => {
  if (document.getElementById('__redchats_xray')) return;
  const s = document.createElement('style');
  s.id = '__redchats_xray';
  s.textContent = '*{outline:1px solid rgba(9,105,218,.45)!important}';
  (document.head || document.documentElement).appendChild(s);
})()
"#;
pub const XRAY_OFF_SCRIPT: &str = r#"
(() => { document.getElementById('__redchats_xray')?.remove(); })()
"#;
pub const RULERS_ON_SCRIPT: &str = r#"
(() => {
  if (document.getElementById('__redchats_rulers')) return;
  const d = document.createElement('div');
  d.id = '__redchats_rulers';
  d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;' +
    'background:' +
    'repeating-linear-gradient(to right,rgba(9,105,218,.35) 0 1px,transparent 1px 10px),' +
    'repeating-linear-gradient(to bottom,rgba(9,105,218,.35) 0 1px,transparent 1px 10px);' +
    'background-size:100% 16px,16px 100%;background-position:top left,top left;background-repeat:no-repeat;';
  document.documentElement.appendChild(d);
})()
"#;
pub const RULERS_OFF_SCRIPT: &str = r#"
(() => { document.getElementById('__redchats_rulers')?.remove(); })()
"#;

/// History capability probe for `code_preview_status`: returns
/// `{back, entries}` — `back` is true when the history stack holds
/// more than the current entry. Forward availability has no
/// standards-based probe and stays host-reported false.
pub const HISTORY_PROBE_SCRIPT: &str = r#"
(() => {
  try {
    return { back: window.history.length > 1, entries: window.history.length };
  } catch { return { back: false, entries: 0 }; }
})()
"#;

/// RP-U27 picker injection seam (F11): fixed script, result validated
/// by [`crate::preview::validate_pick_payload`]. Nothing invokes this in F1 —
/// the future caller must be a user-gesture handler in the main
/// window, on the locked origin only (spec RP-U27 shapes the host
/// half; the UI is F11). Kept as a constant + validator seam here.
pub const PICKER_SCRIPT: &str = r#"
(() => {
  const element = window.__redchatsPickTarget;
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return {
    origin: window.location.origin,
    tag: String(element.tagName || "").slice(0, 32),
    role: String(element.getAttribute("role") || "").slice(0, 32),
    text: String(element.innerText || "").slice(0, 200),
    rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
  };
})()
"#;

#[cfg(test)]
mod tests {
    use super::super::INSPECT_SCRIPT;
    use super::*;
    use crate::preview::{BlockedReason, PreviewError, RawPick, validate_pick_payload};

    #[test]
    fn console_init_is_origin_agnostic_for_manual_browsing() {
        let script = console_init_script("https://www.google.com");
        assert!(script.contains("__redchatsConsoleCapture"));
        assert!(!script.contains("window.location.origin !=="));
        assert!(HISTORY_PROBE_SCRIPT.contains("history.length"));
        assert!(XRAY_ON_SCRIPT.contains("__redchats_xray"));
        assert!(RULERS_ON_SCRIPT.contains("__redchats_rulers"));
        assert!(RULERS_OFF_SCRIPT.contains("remove()"));
    }
    #[test]
    fn picker_script_is_fixed_and_bounded() {
        // The seam script carries no host-side interpolation points.
        assert!(PICKER_SCRIPT.contains("__redchatsPickTarget"));
        assert!(PICKER_SCRIPT.contains("slice(0, 200)"));
        assert!(!INSPECT_SCRIPT.is_empty() && INSPECT_SCRIPT.len() < 8192);
    }
    #[test]
    fn validate_pick_seam_rejects_foreign_origin() {
        let raw: RawPick = serde_json::from_value(serde_json::json!({
            "origin": "http://localhost:9999",
            "tag": "div",
            "role": "",
            "text": "x",
            "rect": {"left": 0.0, "top": 0.0, "width": 1.0, "height": 1.0}
        }))
        .unwrap();
        assert!(matches!(
            validate_pick_payload(&raw, "http://localhost:5173"),
            Err(PreviewError::Blocked(BlockedReason::OffOrigin))
        ));
    }
}
