//! Browser pane backend types: capture, element pick, annotate
//! capture, and device emulation profiles.
//!
//! Honest scope: this crate ships the [`capture::BrowserDriver`]
//! trait, its types, and one real implementation —
//! [`capture::ChromiumDriver`], a headless Chromium driven over
//! loopback CDP (screenshot + element pick against a live page).
//! Nothing here fakes a capture.
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).

pub mod annotate;
pub mod capture;
pub mod devices;
pub mod pick;

pub use annotate::{Annotation, AnnotationCapture};
pub use capture::{BrowserDriver, BrowserError, ChromiumDriver, UploadedScreenshot};
pub use devices::{DeviceProfile, device_by_name, preset_devices};
pub use pick::{PickedElement, Rect, selector_escape};
