//! RP-U11 preview screenshot host: CSS-scale capture seam, typed
//! refs into the artifacts A-10 storage rules (caps 5 MiB /
//! 2560 px long edge / 20 per task; redaction note verbatim), and
//! the session I2-6 evidence emission seam. Context7
//! (`/websites/rs_tauri`, tauri 2.13) surfaces NO webview
//! screenshot-capture API (only `content_protected`, which
//! prevents capture), so the live source is
//! `UnavailableScreenshotSource` — a recorded
//! `unavailable-by-platform` finding (E1 screenshot leg). The
//! typed-ref path is fully tested against a fake capture source;
//! no screenshot bytes ever enter logs or the ref itself.

use super::ActuationError;
use serde::{Deserialize, Serialize};

/// A-10 caps (binding storage rules, landed F12).
pub const MAX_SCREENSHOT_BYTES: usize = 5 * 1024 * 1024;
pub const MAX_SCREENSHOT_LONG_EDGE_PX: u32 = 2560;
pub const MAX_PER_TASK_SCREENSHOTS: usize = 20;
/// Verbatim A-10 redaction note shown on the evidence card.
pub const REDACTION_NOTE: &str = "query strings and metadata removed at capture";

/// Cost class mirror (bridge `shapes/media.ts`): `unknown` until a
/// provider prices the image — never invented.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ScreenshotCostClass {
    Included,
    Metered,
    Unknown,
}

/// Typed screenshot ref (bridge B-U3 `{path,width,height,costClass}`
/// plus the A-10/I2-6 facts). Carries NO bytes and NO page title.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenshotRef {
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub cost_class: ScreenshotCostClass,
    pub size_bytes: usize,
    pub task_id: String,
}

/// Evidence storage location class (A-10): project evidence dir or
/// the deletable app-data cache.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum EvidencePath {
    Project,
    Cache,
}

/// CSS-scale dimensions for a capture: device pixel ratio NEVER
/// inflates the capture by default (RP-U11); a long edge over the
/// A-10 cap is downscaled proportionally instead of refused.
pub fn css_scale_dimensions(css_width: u32, css_height: u32) -> (u32, u32) {
    let long = css_width.max(css_height);
    if long <= MAX_SCREENSHOT_LONG_EDGE_PX || long == 0 {
        return (css_width, css_height);
    }
    let scale = f64::from(MAX_SCREENSHOT_LONG_EDGE_PX) / f64::from(long);
    let down = |v: u32| ((f64::from(v) * scale).floor() as u32).max(1);
    (down(css_width), down(css_height))
}

/// Generated evidence filename: `<ts_ms>-<hash8>.png`. Generated
/// names carry no page title, origin, or secret (A-10 binding).
pub fn evidence_filename(ts_ms: u64, digest8: &str) -> String {
    let safe: String = digest8
        .chars()
        .filter(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
        .take(8)
        .collect();
    format!("{ts_ms}-{safe}.png")
}

/// Redact a URL for display/card facts: query string becomes
/// `?redacted`, credentials never shown (A-10). Defence in depth
/// for text facts; pixels themselves are warned about by I2-6.
pub fn redact_url_for_card(raw_url: &str) -> String {
    match url::Url::parse(raw_url) {
        Ok(mut url) => {
            url.set_query(Some("redacted"));
            url.set_username("").ok();
            url.set_password(None).ok();
            url.to_string()
        }
        Err(_) => "?redacted".to_owned(),
    }
}

/// Strip username-bearing path segments for display (A-10
/// "username paths" redaction): `/home/<user>/…` → `/home/[user]/…`.
pub fn redact_display_path(path: &str) -> String {
    let parts: Vec<&str> = path.split('/').collect();
    let mut out: Vec<String> = Vec::with_capacity(parts.len());
    for (i, part) in parts.iter().enumerate() {
        let username_parent = i >= 2 && matches!(parts.get(i - 1), Some(&"home") | Some(&"Users"));
        if i >= 2 && username_parent && !part.is_empty() {
            out.push("[user]".to_owned());
        } else {
            out.push((*part).to_owned());
        }
    }
    out.join("/")
}

/// One captured frame from a source (bytes stay host-side; only
/// facts cross into the typed ref).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CapturedFrame {
    pub bytes: Vec<u8>,
    /// CSS-pixel viewport/capture size (never device-scaled).
    pub css_width: u32,
    pub css_height: u32,
}

/// Capture seam. Implementations capture at CSS scale only.
pub trait ScreenshotSource {
    fn capture_css_scale(
        &self,
        css_width: u32,
        css_height: u32,
    ) -> Result<CapturedFrame, ActuationError>;
}

/// The shipped source: no live capture API exists in tauri 2.13
/// (Context7 finding above), so this is the recorded
/// `unavailable-by-platform` leg — never a silent empty frame.
#[derive(Debug, Clone, Copy, Default)]
pub struct UnavailableScreenshotSource;

impl ScreenshotSource for UnavailableScreenshotSource {
    fn capture_css_scale(
        &self,
        _css_width: u32,
        _css_height: u32,
    ) -> Result<CapturedFrame, ActuationError> {
        Err(super::unavailable(
            "e1-screenshot",
            "Tauri 2.13/Wry exposes no webview screenshot capture API \
             (Context7 /websites/rs_tauri); live capture leg not run",
        ))
    }
}

/// One capture request (CSS viewport + evidence identity facts).
#[derive(Debug, Clone, Copy)]
pub struct CaptureRequest<'a> {
    pub task_id: &'a str,
    pub css_width: u32,
    pub css_height: u32,
    pub ts_ms: u64,
    pub digest8: &'a str,
    pub location: EvidencePath,
}

/// Per-task evidence store issuing typed refs under the A-10 caps.
/// Counts are per task; the 21st capture for a task is refused by
/// the named cap, as is any frame over 5 MiB (checked BEFORE any
/// ref is issued, so an oversize frame never becomes evidence).
#[derive(Debug, Clone, Default)]
pub struct ScreenshotStore {
    counts: std::collections::HashMap<String, usize>,
}

impl ScreenshotStore {
    pub fn new() -> Self {
        Self::default()
    }
    pub fn count_for(&self, task_id: &str) -> usize {
        self.counts.get(task_id).copied().unwrap_or_default()
    }

    /// Validate one frame against the named A-10 caps.
    pub fn validate_frame(frame: &CapturedFrame) -> Result<(), ActuationError> {
        if frame.bytes.len() > MAX_SCREENSHOT_BYTES {
            return Err(ActuationError::CapExceeded {
                cap: "screenshot-bytes-5mib",
                detail: format!(
                    "capture is {} bytes; cap is {MAX_SCREENSHOT_BYTES}",
                    frame.bytes.len()
                ),
            });
        }
        if frame.css_width == 0 || frame.css_height == 0 {
            return Err(ActuationError::Refused {
                reason: "capture reports a zero CSS dimension".into(),
            });
        }
        Ok(())
    }

    /// Capture via `source` at CSS scale and issue the typed ref.
    /// `digest8` is a host-computed content digest prefix (the
    /// caller hashes frame bytes host-side; the ref carries only
    /// the generated filename, never the bytes or title).
    pub fn capture_and_issue(
        &mut self,
        source: &dyn ScreenshotSource,
        request: &CaptureRequest<'_>,
    ) -> Result<ScreenshotRef, ActuationError> {
        let CaptureRequest {
            task_id,
            css_width,
            css_height,
            ts_ms,
            digest8,
            location,
        } = *request;
        if self.count_for(task_id) >= MAX_PER_TASK_SCREENSHOTS {
            return Err(ActuationError::CapExceeded {
                cap: "screenshots-per-task-20",
                detail: format!(
                    "task {task_id:?} already holds {MAX_PER_TASK_SCREENSHOTS} captures"
                ),
            });
        }
        let frame = source.capture_css_scale(css_width, css_height)?;
        Self::validate_frame(&frame)?;
        let (width, height) = css_scale_dimensions(frame.css_width, frame.css_height);
        let dir = match location {
            EvidencePath::Project => format!(".redchats/code/evidence/{task_id}"),
            EvidencePath::Cache => format!("evidence-cache/{task_id}"),
        };
        let path = format!("{dir}/{}", evidence_filename(ts_ms, digest8));
        let size_bytes = frame.bytes.len();
        *self.counts.entry(task_id.to_owned()).or_default() += 1;
        Ok(ScreenshotRef {
            path,
            width,
            height,
            cost_class: ScreenshotCostClass::Unknown,
            size_bytes,
            task_id: task_id.to_owned(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct FakeSource {
        frame: CapturedFrame,
    }
    impl ScreenshotSource for FakeSource {
        fn capture_css_scale(
            &self,
            _css_width: u32,
            _css_height: u32,
        ) -> Result<CapturedFrame, ActuationError> {
            Ok(self.frame.clone())
        }
    }

    fn req<'a>(
        task_id: &'a str,
        css_width: u32,
        css_height: u32,
        ts_ms: u64,
        digest8: &'a str,
        location: EvidencePath,
    ) -> CaptureRequest<'a> {
        CaptureRequest {
            task_id,
            css_width,
            css_height,
            ts_ms,
            digest8,
            location,
        }
    }

    fn frame(bytes: usize, w: u32, h: u32) -> CapturedFrame {
        CapturedFrame {
            bytes: vec![0x89; bytes],
            css_width: w,
            css_height: h,
        }
    }

    #[test]
    fn css_scale_never_device_scale_and_downscales_long_edge() {
        // CSS-vs-device fixture (RP-U11 acceptance): a 2x DPR
        // viewport still captures at CSS size; only the 2560 cap
        // shrinks, proportionally.
        assert_eq!(css_scale_dimensions(390, 844), (390, 844));
        assert_eq!(css_scale_dimensions(1200, 800), (1200, 800));
        let (w, h) = css_scale_dimensions(5120, 2880);
        assert_eq!(w, 2560);
        assert_eq!(w.max(h), MAX_SCREENSHOT_LONG_EDGE_PX);
    }

    #[test]
    fn oversize_refused_by_name_and_ref_carries_no_bytes() {
        let mut store = ScreenshotStore::new();
        let big = FakeSource {
            frame: frame(MAX_SCREENSHOT_BYTES + 1, 800, 600),
        };
        let err = store
            .capture_and_issue(
                &big,
                &req("task-1", 800, 600, 1, "abc12345", EvidencePath::Project),
            )
            .unwrap_err();
        assert!(
            matches!(&err, ActuationError::CapExceeded { cap, .. } if *cap == "screenshot-bytes-5mib"),
            "{err}"
        );
        assert_eq!(
            store.count_for("task-1"),
            0,
            "oversize never becomes evidence"
        );

        let ok = FakeSource {
            frame: frame(1024, 800, 600),
        };
        let issued = store
            .capture_and_issue(
                &ok,
                &req("task-1", 800, 600, 42, "deadbeef", EvidencePath::Project),
            )
            .unwrap();
        assert_eq!(
            issued.path,
            ".redchats/code/evidence/task-1/42-deadbeef.png"
        );
        assert_eq!((issued.width, issued.height), (800, 600));
        assert_eq!(issued.size_bytes, 1024);
        // No screenshot bytes in the ref or its serialisation.
        let json = serde_json::to_string(&issued).unwrap();
        assert!(!json.contains("base64") && !json.contains("bytes"));
    }

    #[test]
    fn per_task_cap_and_generated_names_carry_no_secrets() {
        let mut store = ScreenshotStore::new();
        let src = FakeSource {
            frame: frame(16, 100, 100),
        };
        for i in 0..MAX_PER_TASK_SCREENSHOTS {
            store
                .capture_and_issue(
                    &src,
                    &req(
                        "task-9",
                        100,
                        100,
                        i as u64,
                        "0123abcd",
                        EvidencePath::Cache,
                    ),
                )
                .unwrap();
        }
        let err = store
            .capture_and_issue(
                &src,
                &req("task-9", 100, 100, 99, "0123abcd", EvidencePath::Cache),
            )
            .unwrap_err();
        assert!(
            matches!(&err, ActuationError::CapExceeded { cap, .. } if *cap == "screenshots-per-task-20"),
            "{err}"
        );
        // A different task is unaffected by task-9's cap.
        assert!(
            store
                .capture_and_issue(
                    &src,
                    &req("task-10", 100, 100, 1, "0123abcd", EvidencePath::Cache),
                )
                .is_ok()
        );
        // Generated names: no title/secret substrings can appear.
        let name = evidence_filename(1_700_000_000_000, "a1B2c3d4e5f6");
        assert_eq!(name, "1700000000000-a12c3d4e.png");
        assert!(!name.contains("token") && !name.contains("Sign"));
        assert_eq!(
            REDACTION_NOTE,
            "query strings and metadata removed at capture"
        );
    }

    #[test]
    fn redaction_strips_query_credentials_and_username_paths() {
        let shown = redact_url_for_card("https://user:pw@shop.test/pay?token=SECRET&next=/home");
        assert!(shown.contains("?redacted"), "{shown}");
        assert!(
            !shown.contains("SECRET") && !shown.contains("pw@"),
            "{shown}"
        );
        assert_eq!(
            redact_display_path("/home/vincent/proj/x"),
            "/home/[user]/proj/x"
        );
    }

    #[test]
    fn live_source_is_recorded_unavailable_not_an_empty_frame() {
        let err = UnavailableScreenshotSource
            .capture_css_scale(800, 600)
            .unwrap_err();
        assert!(
            matches!(err, ActuationError::UnavailableByPlatform { .. }),
            "{err}"
        );
        assert!(err.to_string().contains("e1-screenshot"));
    }
}
