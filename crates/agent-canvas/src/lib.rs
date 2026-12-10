//! Canvas artifact registry: `.canvas.tsx` discovery, artifact
//! identity, and the canvas SDK export-name surface.
//!
//! Discovery and parsing are documented line-scan heuristics, not a
//! TypeScript parser (see [`registry`]).
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).

pub mod artifacts;
pub mod registry;
pub mod sdk;

pub use artifacts::{CanvasArtifact, artifact_id};
pub use registry::{MAX_CANVASES, discover_canvases, document_title};
pub use sdk::{SDK_EXPORTS, is_sdk_export};
