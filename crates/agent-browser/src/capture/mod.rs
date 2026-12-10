//! Browser driving surface: screenshot + element pick.
//!
//! [`BrowserDriver`] is the trait host code depends on. The real
//! implementation shipping in this crate is [`ChromiumDriver`], a
//! headless Chromium driven over loopback CDP (see
//! [`chromium`]). Keeping the trait small (two calls) lets hosts swap
//! transports without touching callers.

use serde::{Deserialize, Serialize};

use crate::devices::DeviceProfile;
use crate::pick::PickedElement;

pub mod chromium;
pub(crate) mod ws;

pub use chromium::ChromiumDriver;

/// Failures a [`BrowserDriver`] can report.
#[derive(Debug, thiserror::Error)]
pub enum BrowserError {
    /// The underlying webview/CDP operation failed; the host fills
    /// in its own diagnostic text.
    #[error("browser driver operation failed: {0}")]
    Driver(String),
    /// The requested device profile is not supported by the driver.
    #[error("unsupported device: {0}")]
    UnsupportedDevice(String),
    /// An element pick matched nothing at the given point.
    #[error("no element at ({x}, {y})")]
    NoElementAt {
        /// Pick x coordinate.
        x: f64,
        /// Pick y coordinate.
        y: f64,
    },
    /// Transport-level failure: process spawn/handshake/websocket IO
    /// or the DevTools HTTP endpoints misbehaving.
    #[error("transport error: {detail}")]
    Transport {
        /// Human-readable diagnostic.
        detail: String,
    },
    /// The peer answered with a CDP protocol error
    /// (`{error: {message}}`), a JS exception, or malformed CDP data.
    #[error("protocol error: {detail}")]
    Protocol {
        /// Human-readable diagnostic.
        detail: String,
    },
    /// No Chromium binary could be located (`$REDCHATS_CHROMIUM` or
    /// `chromium`/`google-chrome`/`google-chrome-stable` on `$PATH`).
    #[error("chromium binary not found: {detail}")]
    BinaryNotFound {
        /// Human-readable diagnostic.
        detail: String,
    },
}

/// Metadata about an uploaded screenshot without retaining its bytes
/// in shared types. The host keeps the PNG itself (file or memory)
/// and records its length here for size accounting/logging.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct UploadedScreenshot {
    /// Length of the PNG byte payload, in bytes.
    pub png_bytes_len: usize,
}

impl UploadedScreenshot {
    /// Record a screenshot from its PNG bytes (length only; the
    /// bytes stay with the host).
    pub fn from_png_bytes(bytes: &[u8]) -> Self {
        Self {
            png_bytes_len: bytes.len(),
        }
    }
}

/// Host-implemented browser driver.
///
/// Implementations drive a real webview/CDP session: resize/emulate
/// to `device`, capture PNG, and resolve elements by point.
/// [`ChromiumDriver`] is the shipped implementation; this crate
/// never fakes a successful capture.
pub trait BrowserDriver: Send {
    /// Screenshot the current page emulated at `device`. Returns
    /// PNG bytes; the host decides where they live afterwards
    /// (see [`UploadedScreenshot`]).
    fn screenshot(&mut self, device: &DeviceProfile) -> Result<Vec<u8>, BrowserError>;

    /// Resolve the element at CSS-pixel point `(x, y)`.
    fn pick_at(&mut self, x: f64, y: f64) -> Result<PickedElement, BrowserError>;
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pick::Rect;

    /// Recording fake — test-only, deliberately not shipped above.
    struct FakeDriver {
        calls: Vec<String>,
        fail_screenshot: bool,
    }

    impl FakeDriver {
        fn new() -> Self {
            Self {
                calls: Vec::new(),
                fail_screenshot: false,
            }
        }
    }

    impl BrowserDriver for FakeDriver {
        fn screenshot(&mut self, device: &DeviceProfile) -> Result<Vec<u8>, BrowserError> {
            self.calls.push(format!(
                "screenshot:{}x{}@{}",
                device.width, device.height, device.dpr
            ));
            if self.fail_screenshot {
                return Err(BrowserError::Driver("fake failure".into()));
            }
            // Minimal PNG magic header; content is the fake's business.
            Ok(vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a])
        }

        fn pick_at(&mut self, x: f64, y: f64) -> Result<PickedElement, BrowserError> {
            self.calls.push(format!("pick:{x},{y}"));
            Ok(PickedElement {
                selector: "#login".into(),
                tag: "button".into(),
                text: "Sign in".into(),
                rect: Rect {
                    x,
                    y,
                    w: 88.0,
                    h: 32.0,
                },
            })
        }
    }

    #[test]
    fn trait_object_records_calls() {
        let device = crate::devices::device_by_name("iPhone 14").expect("preset");
        // Through a trait object, as a host would hold it.
        let mut driver: Box<dyn BrowserDriver> = Box::new(FakeDriver::new());

        let png = driver.screenshot(&device).expect("screenshot");
        assert_eq!(&png[..4], &[0x89, b'P', b'N', b'G']);
        assert_eq!(
            UploadedScreenshot::from_png_bytes(&png).png_bytes_len,
            png.len()
        );

        let picked = driver.pick_at(12.5, 40.0).expect("pick");
        assert_eq!(picked.tag, "button");
        assert_eq!(picked.display_label(), "button \"Sign in\"");
    }

    #[test]
    fn fake_can_be_borrowed_to_inspect_calls() {
        let device = crate::devices::device_by_name("Desktop").expect("preset");
        let mut fake = FakeDriver::new();
        let _ = fake.screenshot(&device).expect("screenshot");
        let _ = fake.pick_at(1.0, 2.0).expect("pick");
        assert_eq!(fake.calls, ["screenshot:1440x900@1", "pick:1,2"]);
    }

    #[test]
    fn driver_errors_propagate() {
        let device = crate::devices::device_by_name("Desktop").expect("preset");
        let mut fake = FakeDriver {
            calls: Vec::new(),
            fail_screenshot: true,
        };
        let err = fake.screenshot(&device).expect_err("must fail");
        assert!(matches!(err, BrowserError::Driver(_)), "err: {err:?}");
        assert!(err.to_string().contains("fake failure"));

        let err = BrowserError::UnsupportedDevice("hologram".into());
        assert_eq!(err.to_string(), "unsupported device: hologram");
        let err = BrowserError::NoElementAt { x: 3.0, y: 4.0 };
        assert_eq!(err.to_string(), "no element at (3, 4)");

        let err = BrowserError::Transport {
            detail: "ws closed".into(),
        };
        assert_eq!(err.to_string(), "transport error: ws closed");
        let err = BrowserError::Protocol {
            detail: "bad method".into(),
        };
        assert_eq!(err.to_string(), "protocol error: bad method");
        let err = BrowserError::BinaryNotFound {
            detail: "no chromium".into(),
        };
        assert_eq!(err.to_string(), "chromium binary not found: no chromium");
    }
}
