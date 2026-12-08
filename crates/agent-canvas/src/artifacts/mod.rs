//! Canvas artifact value type and its slug id.
//!
//! The artifact type lives here (not in `registry`) so registry
//! discovery and any future host code share one definition.

use serde::{Deserialize, Serialize};

/// One discovered `.canvas.tsx` file.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CanvasArtifact {
    /// Path relative to the discovery root, `/`-separated.
    pub path: String,
    /// Default-exported (or first component) name parsed from the
    /// source — see `registry::parse_component` for the heuristic.
    /// `None` when no known pattern matched.
    pub component: Option<String>,
    /// Explicit `title: "..."` string found in the source, if any.
    /// `None` otherwise (titles are not inferred from filenames).
    pub title: Option<String>,
}

impl CanvasArtifact {
    /// Build an artifact from its parts.
    pub fn new(path: impl Into<String>, component: Option<String>, title: Option<String>) -> Self {
        Self {
            path: path.into(),
            component,
            title,
        }
    }

    /// Slug id for this artifact's path — see [`artifact_id`].
    pub fn id(&self) -> String {
        artifact_id(&self.path)
    }
}

/// Slugify a path for use as an artifact id: lowercase, every
/// non-alphanumeric character becomes `-`, runs of `-` collapse,
/// and leading/trailing `-` are trimmed.
///
/// E.g. `"My Canvas/Page One.canvas.tsx"` →
/// `"my-canvas-page-one-canvas-tsx"`. A path with no alphanumeric
/// characters slugs to `""`.
pub fn artifact_id(path: &str) -> String {
    let mut out = String::with_capacity(path.len());
    for ch in path.chars() {
        if ch.is_alphanumeric() {
            out.extend(ch.to_lowercase());
        } else if !out.is_empty() && !out.ends_with('-') {
            out.push('-');
        }
    }
    while out.ends_with('-') {
        out.pop();
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slug_lowercases_and_separates() {
        assert_eq!(
            artifact_id("My Canvas/Page One.canvas.tsx"),
            "my-canvas-page-one-canvas-tsx"
        );
        assert_eq!(artifact_id("dashboard"), "dashboard");
        assert_eq!(artifact_id("a/b/c.canvas.tsx"), "a-b-c-canvas-tsx");
    }

    #[test]
    fn slug_collapses_and_trims_separators() {
        assert_eq!(artifact_id("--Weird___Path--"), "weird-path");
        assert_eq!(artifact_id("  spaced  out  "), "spaced-out");
        assert_eq!(artifact_id("---"), "");
        assert_eq!(artifact_id(""), "");
    }

    #[test]
    fn slug_keeps_digits_and_unicode_letters() {
        assert_eq!(artifact_id("Q3 Report 2026"), "q3-report-2026");
        assert_eq!(artifact_id("Café Menu"), "café-menu");
    }

    #[test]
    fn artifact_id_method_and_serde_round_trip() {
        let artifact = CanvasArtifact::new(
            "boards/Test One.canvas.tsx",
            Some("TestOne".to_string()),
            Some("Test One".to_string()),
        );
        assert_eq!(artifact.id(), "boards-test-one-canvas-tsx");
        let json = serde_json::to_string(&artifact).expect("serialize");
        let back: CanvasArtifact = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, artifact);
    }
}
