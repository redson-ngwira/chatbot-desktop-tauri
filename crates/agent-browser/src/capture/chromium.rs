//! Real headless-Chromium [`BrowserDriver`] over the DevTools protocol.
//!
//! [`ChromiumDriver::launch`] spawns headless Chromium with a loopback
//! remote-debugging port, discovers the page target via the DevTools HTTP
//! endpoints (`/json/list`, falling back to `/json`, then browser-level
//! `Target.attachToTarget`), and speaks CDP over [`super::ws`].
//! `screenshot` applies `Emulation.setDeviceMetricsOverride` for the
//! requested [`DeviceProfile`] and captures via `Page.captureScreenshot`;
//! `pick_at` evaluates `document.elementFromPoint` in the page.
//!
//! Linux-first: binary lookup, `--headless=new` flags and process
//! management assume a Unix-like host. Loopback plaintext CDP only.

use std::env;
use std::fs;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use super::ws::WsClient;
use super::{BrowserDriver, BrowserError};
use crate::devices::DeviceProfile;
use crate::pick::{PickedElement, Rect};

/// How long [`ChromiumDriver::launch`] waits for DevTools HTTP endpoints.
const READY_TIMEOUT: Duration = Duration::from_secs(10);
/// How long to poll for a page target after the endpoints are up.
const PAGE_TIMEOUT: Duration = Duration::from_secs(5);
/// How long [`ChromiumDriver::navigate`] waits for `readyState`.
const LOAD_TIMEOUT: Duration = Duration::from_secs(10);
const POLL_INTERVAL: Duration = Duration::from_millis(100);

mod cdp;

use cdp::{
    PICK_SCRIPT, extract_ws_url, find_page_ws_url, free_port, href_matches, http_get,
    is_executable, temp_profile_dir, transport, ws_call,
};

/// Headless Chromium driven over loopback CDP. One instance owns one
/// browser process and one page target; it is not reusable after
/// [`Drop`] kills the child.
pub struct ChromiumDriver {
    child: Option<Child>,
    ws: WsClient,
    session_id: Option<String>,
    next_id: i64,
    profile_dir: PathBuf,
    enabled: bool,
}

impl ChromiumDriver {
    /// Locate a Chromium binary: `$REDCHATS_CHROMIUM` when set and
    /// executable, otherwise the first executable `chromium`,
    /// `google-chrome`, or `google-chrome-stable` on `$PATH`.
    pub fn locate_binary() -> Option<PathBuf> {
        if let Ok(override_path) = env::var("REDCHATS_CHROMIUM")
            && !override_path.is_empty()
        {
            let candidate = PathBuf::from(&override_path);
            if is_executable(&candidate) {
                return Some(candidate);
            }
        }
        let path_var = env::var_os("PATH")?;
        for dir in env::split_paths(&path_var) {
            for name in ["chromium", "google-chrome", "google-chrome-stable"] {
                let candidate = dir.join(name);
                if is_executable(&candidate) {
                    return Some(candidate);
                }
            }
        }
        None
    }

    /// Whether a Chromium binary is locatable (no process started).
    pub fn is_available() -> bool {
        Self::locate_binary().is_some()
    }

    /// Launch headless Chromium onto its initial `about:blank` page. A throwaway
    /// `--user-data-dir` is required (Chrome ≥136 ignores the port for the default profile).
    pub fn launch() -> Result<Self, BrowserError> {
        let binary = Self::locate_binary().ok_or_else(|| BrowserError::BinaryNotFound {
            detail: "no executable chromium, google-chrome, or \
                     google-chrome-stable on PATH (or REDCHATS_CHROMIUM)"
                .to_string(),
        })?;
        let port = free_port()?;
        let profile_dir = temp_profile_dir();
        fs::create_dir_all(&profile_dir).map_err(|e| {
            transport(format!(
                "creating chromium profile dir {}: {e}",
                profile_dir.display()
            ))
        })?;

        let mut command = Command::new(&binary);
        command
            .args([
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                "--disable-dev-shm-usage",
                "--no-first-run",
                "--disable-extensions",
                &format!("--remote-debugging-port={port}"),
                "--remote-debugging-address=127.0.0.1",
                &format!("--user-data-dir={}", profile_dir.display()),
                "--window-size=1280,800",
                "about:blank",
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        // Own process group so Drop kills Chromium's helpers too, not just the main process.
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            command.process_group(0);
        }
        let mut child = match command.spawn() {
            Ok(child) => child,
            Err(e) => {
                let _ = fs::remove_dir_all(&profile_dir);
                return Err(BrowserError::Driver(format!(
                    "spawning {}: {e}",
                    binary.display()
                )));
            }
        };

        match Self::connect(&mut child, port) {
            Ok((ws, session_id)) => Ok(Self {
                child: Some(child),
                ws,
                session_id,
                next_id: 1,
                profile_dir,
                enabled: false,
            }),
            Err(e) => {
                kill_child(&mut child);
                let _ = fs::remove_dir_all(&profile_dir);
                Err(e)
            }
        }
    }

    /// Wait for the DevTools HTTP server, then attach to a page (page-level websocket
    /// from `/json/list`, else browser-level `Target.createTarget` + flattened attach).
    fn connect(child: &mut Child, port: u16) -> Result<(WsClient, Option<String>), BrowserError> {
        let deadline = Instant::now() + READY_TIMEOUT;
        let browser_ws_url: Option<String> = loop {
            if let Some(status) = child
                .try_wait()
                .map_err(|e| BrowserError::Driver(format!("checking chromium process: {e}")))?
            {
                return Err(BrowserError::Driver(format!(
                    "chromium exited early ({status}) before remote debugging was ready"
                )));
            }
            if let Ok(body) = http_get(port, "/json/version")
                && let Some(url) = extract_ws_url(&body)
            {
                break Some(url);
            }
            if Instant::now() >= deadline {
                return Err(transport(format!(
                    "chromium remote debugging on port {port} not ready within {READY_TIMEOUT:?}"
                )));
            }
            std::thread::sleep(POLL_INTERVAL);
        };

        let page_deadline = Instant::now() + PAGE_TIMEOUT;
        loop {
            for path in ["/json/list", "/json"] {
                if let Ok(body) = http_get(port, path)
                    && let Some(url) = find_page_ws_url(&body)
                {
                    return Ok((WsClient::connect_url(&url)?, None));
                }
            }
            if Instant::now() >= page_deadline {
                break;
            }
            std::thread::sleep(POLL_INTERVAL);
        }

        // Fallback: browser-level session, create + attach a target.
        let browser_url = browser_ws_url.ok_or_else(|| {
            transport("no webSocketDebuggerUrl from /json/version and no page target")
        })?;
        let mut ws = WsClient::connect_url(&browser_url)?;
        let mut next_id: i64 = 1;
        let created = ws_call(
            &mut ws,
            &mut next_id,
            None,
            "Target.createTarget",
            json!({ "url": "about:blank" }),
        )?;
        let target_id = created
            .get("targetId")
            .and_then(Value::as_str)
            .ok_or_else(|| BrowserError::Protocol {
                detail: "Target.createTarget returned no targetId".to_string(),
            })?
            .to_string();
        let attached = ws_call(
            &mut ws,
            &mut next_id,
            None,
            "Target.attachToTarget",
            json!({ "targetId": target_id, "flatten": true }),
        )?;
        let session_id = attached
            .get("sessionId")
            .and_then(Value::as_str)
            .ok_or_else(|| BrowserError::Protocol {
                detail: "Target.attachToTarget returned no sessionId".to_string(),
            })?
            .to_string();
        Ok((ws, Some(session_id)))
    }

    fn call(&mut self, method: &str, params: Value) -> Result<Value, BrowserError> {
        ws_call(
            &mut self.ws,
            &mut self.next_id,
            self.session_id.as_deref(),
            method,
            params,
        )
    }

    /// Enable the Page and Runtime domains once per session.
    fn enable_domains(&mut self) -> Result<(), BrowserError> {
        if self.enabled {
            return Ok(());
        }
        self.call("Page.enable", json!({}))?;
        // Runtime.evaluate works even if enabling Runtime is refused; do not fail over it.
        let _ = self.call("Runtime.enable", json!({}));
        self.enabled = true;
        Ok(())
    }

    /// Evaluate `expression` with `returnByValue`; returns the resulting JS
    /// value (`null` when the value is undefined or JS `null`).
    fn evaluate_value(&mut self, expression: &str) -> Result<Value, BrowserError> {
        let result = self.call(
            "Runtime.evaluate",
            json!({ "expression": expression, "returnByValue": true }),
        )?;
        if let Some(exc) = result.get("exceptionDetails") {
            let detail = exc
                .get("exception")
                .and_then(|e| e.get("description"))
                .and_then(Value::as_str)
                .or_else(|| exc.get("text").and_then(Value::as_str))
                .unwrap_or("unknown JS exception")
                .to_string();
            return Err(BrowserError::Protocol {
                detail: format!("Runtime.evaluate failed: {detail}"),
            });
        }
        Ok(result
            .get("result")
            .and_then(|r| r.get("value"))
            .cloned()
            .unwrap_or(Value::Null))
    }

    /// Navigate to `url`; wait until `document.readyState` is `complete` there (10s).
    pub fn navigate(&mut self, url: &str) -> Result<(), BrowserError> {
        self.enable_domains()?;
        let result = self.call("Page.navigate", json!({ "url": url }))?;
        if let Some(error_text) = result.get("errorText").and_then(Value::as_str) {
            return Err(BrowserError::Driver(format!(
                "Page.navigate {url} failed: {error_text}"
            )));
        }
        self.wait_for_load(url)
    }

    fn string_value(&mut self, expression: &str) -> Result<String, BrowserError> {
        self.enable_domains()?;
        let value = self.evaluate_value(expression)?;
        Ok(value.as_str().unwrap_or_default().to_string())
    }

    /// Current page title (`document.title`); empty when missing/non-string.
    pub fn title(&mut self) -> Result<String, BrowserError> {
        self.string_value("document.title")
    }

    /// Current page URL (`location.href`); empty when missing/non-string.
    pub fn current_url(&mut self) -> Result<String, BrowserError> {
        self.string_value("location.href")
    }

    fn wait_for_load(&mut self, url: &str) -> Result<(), BrowserError> {
        let deadline = Instant::now() + LOAD_TIMEOUT;
        let mut last_err: Option<BrowserError> = None;
        loop {
            match self.evaluate_value("({ready: document.readyState, href: location.href})") {
                Ok(state) => {
                    let ready = state.get("ready").and_then(Value::as_str).unwrap_or("");
                    let href = state.get("href").and_then(Value::as_str).unwrap_or("");
                    if ready == "complete"
                        && (href_matches(href, url)
                            || (url.starts_with("data:") && href.starts_with("data:")))
                    {
                        return Ok(());
                    }
                }
                Err(e) => last_err = Some(e),
            }
            if Instant::now() >= deadline {
                break;
            }
            std::thread::sleep(POLL_INTERVAL);
        }
        // Last resort: page finished loading under a normalized URL serialization.
        if let Ok(Value::String(ready)) = self.evaluate_value("document.readyState")
            && ready == "complete"
        {
            return Ok(());
        }
        Err(match last_err {
            Some(e) => BrowserError::Driver(format!("timed out waiting for {url} to load: {e}")),
            None => BrowserError::Driver(format!(
                "timed out waiting for {url} to load (readyState never complete at URL)"
            )),
        })
    }
}

impl BrowserDriver for ChromiumDriver {
    fn screenshot(&mut self, device: &DeviceProfile) -> Result<Vec<u8>, BrowserError> {
        self.enable_domains()?;
        // Best effort: some builds ignore device metrics headless; capture still works.
        let _ = self.call(
            "Emulation.setDeviceMetricsOverride",
            json!({
                "width": device.width,
                "height": device.height,
                "deviceScaleFactor": device.dpr,
                "mobile": device.mobile,
            }),
        );
        let result = self.call(
            "Page.captureScreenshot",
            json!({ "format": "png", "fromSurface": true }),
        )?;
        let data =
            result
                .get("data")
                .and_then(Value::as_str)
                .ok_or_else(|| BrowserError::Protocol {
                    detail: "Page.captureScreenshot returned no data".to_string(),
                })?;
        STANDARD.decode(data).map_err(|e| BrowserError::Protocol {
            detail: format!("screenshot base64 decode failed: {e}"),
        })
    }

    fn pick_at(&mut self, x: f64, y: f64) -> Result<PickedElement, BrowserError> {
        self.enable_domains()?;
        let expression = PICK_SCRIPT
            .replace("__X__", &x.to_string())
            .replace("__Y__", &y.to_string());
        let value = self.evaluate_value(&expression)?;
        if value.is_null() {
            return Err(BrowserError::NoElementAt { x, y });
        }
        let text_of = |key: &str| {
            value
                .get(key)
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string()
        };
        let number_of = |key: &str| {
            value
                .get("rect")
                .and_then(|r| r.get(key))
                .and_then(Value::as_f64)
                .unwrap_or(0.0)
        };
        Ok(PickedElement {
            selector: text_of("selector"),
            tag: text_of("tag"),
            text: text_of("text"),
            rect: Rect {
                x: number_of("x"),
                y: number_of("y"),
                w: number_of("width"),
                h: number_of("height"),
            },
        })
    }
}

/// Kill the browser process and, on Unix, its whole process group
/// (spawned as a group leader), then reap it.
fn kill_child(child: &mut Child) {
    #[cfg(unix)]
    {
        let pgid = child.id();
        let _ = Command::new("kill")
            .args(["-KILL", &format!("-{pgid}")])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

impl Drop for ChromiumDriver {
    fn drop(&mut self) {
        if let Some(mut child) = self.child.take() {
            kill_child(&mut child);
        }
        // Helpers can outlive the main process and recreate profile files; retry
        // removal briefly instead of leaking it. The clean path needs no delay.
        for _ in 0..40 {
            if !self.profile_dir.exists() {
                break;
            }
            if fs::remove_dir_all(&self.profile_dir).is_ok() {
                break;
            }
            std::thread::sleep(Duration::from_millis(125));
        }
    }
}

#[cfg(test)]
mod tests;
