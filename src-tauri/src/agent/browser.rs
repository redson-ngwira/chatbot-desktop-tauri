//! Browser-pane commands over the shared [`ChromiumDriver`].
//!
//! Thin `#[tauri::command]` wrappers over testable `*_inner`
//! helpers taking `&AgentState` (unit-testable without Tauri), in
//! the style of `sessions`. One driver lives in
//! [`AgentState::browser`]: it is lazily launched on first use,
//! serialized by that mutex, and its page state (current URL,
//! emulation) persists across commands by design.
//!
//! Launch/screenshot are slow and blocking, so the async commands
//! never hold the browser lock across `.await`: they clone the
//! `Arc<Mutex<…>>` into a `spawn_blocking` closure, and the lock
//! is only taken on that blocking thread.

use std::sync::{Arc, Mutex};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde::{Deserialize, Serialize};
use tauri::State;

use redchats_agent_browser::BrowserDriver as _;
use redchats_agent_browser::capture::ChromiumDriver;
use redchats_agent_browser::devices::{DeviceProfile, device_by_name, preset_devices};

use super::state::AgentState;

type CmdResult<T> = Result<T, String>;
type BrowserArc = Arc<Mutex<Option<ChromiumDriver>>>;

// --- DTOs (wire shapes, camelCase) ---

/// One built-in device preset for the browser pane.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceDto {
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub dpr: f32,
    pub mobile: bool,
}

/// Bounding rect of a picked element, CSS pixels.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RectDto {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// The element resolved at a picked point.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PickDto {
    pub selector: String,
    pub tag: String,
    pub text: String,
    pub rect: RectDto,
}

/// Result of navigating the shared driver.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NavigateResult {
    /// Page URL after navigation (`location.href`).
    pub url: String,
    /// Page title after navigation (`document.title`).
    pub title: String,
}

/// Screenshot of the current page at one device preset.
/// `width`/`height` are the preset's CSS-pixel viewport; the PNG
/// bytes themselves are at `dpr` scale (see `byteLen`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenshotResult {
    /// Resolved preset name actually used.
    pub device: String,
    /// Viewport width in CSS pixels.
    pub width: u32,
    /// Viewport height in CSS pixels.
    pub height: u32,
    /// Length of the decoded PNG payload, in bytes.
    pub byte_len: usize,
    /// PNG bytes, base64 (`STANDARD`) encoded.
    pub png_base64: String,
}

// --- driver access (lock + lazy launch) ---

/// Run `f` against the shared driver behind `browser`: lock
/// (poison → error string, never a panic on the webview thread),
/// lazily launch Chromium when none is running (a failed launch
/// maps the [`redchats_agent_browser::BrowserError`] to a string
/// and stores nothing partial, so the next call retries), then
/// run `f`.
fn with_browser<T>(
    browser: &BrowserArc,
    f: impl FnOnce(&mut ChromiumDriver) -> CmdResult<T>,
) -> CmdResult<T> {
    let mut driver = browser
        .lock()
        .map_err(|error| format!("browser lock poisoned: {error}"))?;
    if driver.is_none() {
        let launched = ChromiumDriver::launch().map_err(|error| error.to_string())?;
        *driver = Some(launched);
    }
    let driver = driver.as_mut().expect("browser driver just launched");
    f(driver)
}

/// Run `f` against the shared driver in `state` (see
/// [`with_browser`]); the testable seam the `*_inner` helpers
/// and tests build on.
pub fn browser_inner<T>(
    state: &AgentState,
    f: impl FnOnce(&mut ChromiumDriver) -> CmdResult<T>,
) -> CmdResult<T> {
    with_browser(&state.browser, f)
}

// --- inner helpers (testable without Tauri) ---

/// Built-in device presets; needs no driver.
pub fn devices_inner() -> Vec<DeviceDto> {
    preset_devices()
        .into_iter()
        .map(|device| DeviceDto {
            name: device.name,
            width: device.width,
            height: device.height,
            dpr: device.dpr,
            mobile: device.mobile,
        })
        .collect()
}

fn navigate_op(driver: &mut ChromiumDriver, url: &str) -> CmdResult<NavigateResult> {
    driver.navigate(url).map_err(|error| error.to_string())?;
    let current_url = driver.current_url().map_err(|error| error.to_string())?;
    let title = driver.title().map_err(|error| error.to_string())?;
    Ok(NavigateResult {
        url: current_url,
        title,
    })
}

fn navigate_with_browser(browser: &BrowserArc, url: &str) -> CmdResult<NavigateResult> {
    with_browser(browser, |driver| navigate_op(driver, url))
}

/// Navigate the shared driver to `url`, reporting the resulting
/// page URL and title.
pub fn navigate_inner(state: &AgentState, url: &str) -> CmdResult<NavigateResult> {
    navigate_with_browser(&state.browser, url)
}

/// Resolve the screenshot preset: exact `device_name` match when
/// given, else (or on no match) the `"Desktop"` preset — the
/// last built-in; the first preset is the fallback of last
/// resort should the desktop entry ever disappear.
fn resolve_device(device_name: Option<&str>) -> DeviceProfile {
    device_name
        .and_then(device_by_name)
        .or_else(|| device_by_name("Desktop"))
        .or_else(|| preset_devices().into_iter().next())
        .expect("built-in device presets are non-empty")
}

fn screenshot_op(
    driver: &mut ChromiumDriver,
    device: &DeviceProfile,
) -> CmdResult<ScreenshotResult> {
    let png = driver
        .screenshot(device)
        .map_err(|error| error.to_string())?;
    Ok(ScreenshotResult {
        device: device.name.clone(),
        width: device.width,
        height: device.height,
        byte_len: png.len(),
        png_base64: STANDARD.encode(&png),
    })
}

fn screenshot_with_browser(
    browser: &BrowserArc,
    device_name: Option<&str>,
) -> CmdResult<ScreenshotResult> {
    let device = resolve_device(device_name);
    with_browser(browser, |driver| screenshot_op(driver, &device))
}

/// Screenshot the current page at `device_name`'s preset (see
/// [`resolve_device`] for the default).
pub fn screenshot_inner(
    state: &AgentState,
    device_name: Option<&str>,
) -> CmdResult<ScreenshotResult> {
    screenshot_with_browser(&state.browser, device_name)
}

fn pick_op(driver: &mut ChromiumDriver, x: f64, y: f64) -> CmdResult<PickDto> {
    let picked = driver.pick_at(x, y).map_err(|error| error.to_string())?;
    Ok(PickDto {
        selector: picked.selector,
        tag: picked.tag,
        text: picked.text,
        rect: RectDto {
            x: picked.rect.x,
            y: picked.rect.y,
            width: picked.rect.w,
            height: picked.rect.h,
        },
    })
}

fn pick_with_browser(browser: &BrowserArc, x: f64, y: f64) -> CmdResult<PickDto> {
    with_browser(browser, |driver| pick_op(driver, x, y))
}

/// Resolve the element at CSS-pixel point `(x, y)`.
pub fn pick_inner(state: &AgentState, x: f64, y: f64) -> CmdResult<PickDto> {
    pick_with_browser(&state.browser, x, y)
}

// --- Tauri commands ---

/// Built-in device presets for the browser pane. No driver
/// needed, so this stays a plain synchronous command.
#[tauri::command]
pub fn agent_browser_devices() -> Vec<DeviceDto> {
    devices_inner()
}

/// Navigate the shared browser to `url`.
#[tauri::command]
pub async fn agent_browser_navigate(
    state: State<'_, AgentState>,
    url: String,
) -> CmdResult<NavigateResult> {
    let browser = Arc::clone(&state.inner().browser);
    tauri::async_runtime::spawn_blocking(move || navigate_with_browser(&browser, &url))
        .await
        .map_err(|error| format!("browser task failed to join: {error}"))?
}

/// Screenshot the current page at `device_name`'s preset
/// (default: Desktop; see [`resolve_device`]).
#[tauri::command]
pub async fn agent_browser_screenshot(
    state: State<'_, AgentState>,
    device_name: Option<String>,
) -> CmdResult<ScreenshotResult> {
    let browser = Arc::clone(&state.inner().browser);
    tauri::async_runtime::spawn_blocking(move || {
        screenshot_with_browser(&browser, device_name.as_deref())
    })
    .await
    .map_err(|error| format!("browser task failed to join: {error}"))?
}

/// Resolve the element at CSS-pixel point `(x, y)`.
#[tauri::command]
pub async fn agent_browser_pick(
    state: State<'_, AgentState>,
    x: f64,
    y: f64,
) -> CmdResult<PickDto> {
    let browser = Arc::clone(&state.inner().browser);
    tauri::async_runtime::spawn_blocking(move || pick_with_browser(&browser, x, y))
        .await
        .map_err(|error| format!("browser task failed to join: {error}"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_agent_browser::BrowserError;

    /// Same fixture as the `redchats-agent-browser` live tests:
    /// `<title>PickTest</title>`, a `<div id="target">` at
    /// left:100px, top:50px, 200x80, text `HelloPick`, body
    /// margin 0, percent-encoded (the `#`/quotes/spaces in a
    /// data URL must not reach Chromium raw).
    const DATA_URL: &str = "data:text/html,%3Chtml%3E%3Ctitle%3EPickTest%3C/title%3E%3Cmeta%20name=%22viewport%22%20content=%22width%3Ddevice-width%2C%20initial-scale%3D1%22%3E%3Cbody%20style=%22margin%3A0%22%3E%3Cdiv%20id=%22target%22%20style=%22position%3Aabsolute%3Bleft%3A100px%3Btop%3A50px%3Bwidth%3A200px%3Bheight%3A80px%22%3EHelloPick%3C/div%3E%3C/body%3E%3C/html%3E";

    fn test_state(tag: &str) -> (AgentState, std::path::PathBuf) {
        static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!(
            "redchats-agent-browser-{tag}-{}-{n}.json",
            std::process::id()
        ));
        let _ = std::fs::remove_file(&path);
        (AgentState::with_store_path(path.clone()), path)
    }

    #[test]
    fn devices_inner_lists_presets_with_camel_case_dtos() {
        let devices = devices_inner();
        assert!(!devices.is_empty(), "preset list must be non-empty");
        assert!(
            devices.iter().any(|d| d.name.contains("iPhone")),
            "devices should contain an iPhone preset: {devices:?}"
        );
        assert!(
            devices.iter().any(|d| d.name == "Desktop"),
            "devices should contain the Desktop default: {devices:?}"
        );

        // Wire shape: camelCase keys, incl. the screenshot fields.
        let json = serde_json::to_string(&devices[0]).expect("serialize device");
        assert!(json.contains("\"name\":"), "json: {json}");
        let shot = ScreenshotResult {
            device: "Desktop".into(),
            width: 1440,
            height: 900,
            byte_len: 3,
            png_base64: "AAAA".into(),
        };
        let json = serde_json::to_string(&shot).expect("serialize screenshot");
        assert!(json.contains("\"byteLen\":3"), "json: {json}");
        assert!(json.contains("\"pngBase64\":\"AAAA\""), "json: {json}");
    }

    #[test]
    fn live_navigate_pick_and_screenshot() {
        // Guard: BinaryNotFound (no chromium binary on this host)
        // is a documented skip; a present binary must launch.
        match ChromiumDriver::launch() {
            Ok(probe) => drop(probe),
            Err(BrowserError::BinaryNotFound { detail }) => {
                eprintln!("skip: chromium binary not found: {detail}");
                return;
            }
            Err(error) => panic!("chromium launch failed unexpectedly: {error}"),
        }

        let (state, path) = test_state("live");
        let navigated = navigate_inner(&state, DATA_URL).expect("navigate data URL");
        assert_eq!(navigated.title, "PickTest");
        assert!(
            navigated.url.starts_with("data:"),
            "url should be the data URL, got: {}",
            navigated.url
        );

        let picked = pick_inner(&state, 150.0, 80.0).expect("pick inside #target");
        assert!(
            picked.selector.contains("target"),
            "selector should contain target: {}",
            picked.selector
        );

        // No device name: documents the Desktop default.
        let shot = screenshot_inner(&state, None).expect("screenshot");
        assert_eq!(shot.device, "Desktop");
        assert_eq!((shot.width, shot.height), (1440, 900));
        assert!(shot.byte_len > 0, "PNG must be non-empty");
        let png = STANDARD.decode(&shot.png_base64).expect("png base64");
        assert_eq!(png.len(), shot.byte_len, "byteLen must match the PNG");
        assert_eq!(
            &png[..8],
            &[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a],
            "PNG magic"
        );

        let _ = std::fs::remove_file(&path);
    }
}
