//! Point annotations pinned onto a captured browser viewport.
//!
//! PNG bytes themselves never live in these types (serde-hostile);
//! [`AnnotationCapture::image_ref`] is a data URL or a host-stored
//! path the host resolves.

use serde::{Deserialize, Serialize};

/// One annotation pinned at `(x, y)` coordinate space of the capture
/// (CSS pixels in the emulated viewport).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Annotation {
    /// Stable id, assigned by [`AnnotationCapture::add_annotation`]
    /// as `ann-{n}` (1-based insertion order).
    pub id: String,
    /// Horizontal position.
    pub x: f64,
    /// Vertical position.
    pub y: f64,
    /// Annotation text.
    pub text: String,
}

/// A screenshot (by reference) plus the annotations pinned on it.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct AnnotationCapture {
    /// Data URL (`data:image/png;base64,…`) or host-stored path
    /// identifying the viewport image. The host owns the bytes.
    pub image_ref: String,
    /// Annotations in insertion order.
    pub annotations: Vec<Annotation>,
    /// Device preset name the capture was taken at, e.g. `"iPhone 14"`.
    pub device: String,
}

impl AnnotationCapture {
    /// Empty capture for `image_ref` taken at `device`.
    pub fn new(image_ref: impl Into<String>, device: impl Into<String>) -> Self {
        Self {
            image_ref: image_ref.into(),
            annotations: Vec::new(),
            device: device.into(),
        }
    }

    /// Append an annotation, assigning the next `ann-{n}` id
    /// (`n = annotations.len() + 1` at insertion). Returns the
    /// stored annotation.
    pub fn add_annotation(&mut self, x: f64, y: f64, text: impl Into<String>) -> &Annotation {
        let id = format!("ann-{}", self.annotations.len() + 1);
        self.annotations.push(Annotation {
            id,
            x,
            y,
            text: text.into(),
        });
        // Safe: we just pushed it.
        self.annotations.last().expect("just pushed")
    }

    /// Number of annotations.
    pub fn len(&self) -> usize {
        self.annotations.len()
    }

    /// Whether there are no annotations.
    pub fn is_empty(&self) -> bool {
        self.annotations.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn annotation_ids_sequence_from_ann_1() {
        let mut capture = AnnotationCapture::new("data:image/png;base64,AAAA", "iPhone 14");
        assert!(capture.is_empty());

        let first = capture.add_annotation(10.0, 20.0, "login button").clone();
        assert_eq!(first.id, "ann-1");
        assert_eq!(
            (first.x, first.y, first.text.as_str()),
            (10.0, 20.0, "login button")
        );

        let second = capture.add_annotation(30.0, 40.0, "hero overlaps").clone();
        assert_eq!(second.id, "ann-2");

        let third = capture.add_annotation(0.0, 0.0, "top").clone();
        assert_eq!(third.id, "ann-3");

        assert_eq!(capture.len(), 3);
        assert_eq!(capture.device, "iPhone 14");
        assert_eq!(capture.image_ref, "data:image/png;base64,AAAA");
        let ids: Vec<&str> = capture.annotations.iter().map(|a| a.id.as_str()).collect();
        assert_eq!(ids, ["ann-1", "ann-2", "ann-3"]);
    }

    #[test]
    fn capture_has_no_image_bytes_and_serde_round_trips() {
        let mut capture = AnnotationCapture::new("/tmp/shot.png", "Desktop");
        capture.add_annotation(1.5, 2.5, "note");
        let json = serde_json::to_string(&capture).expect("serialize");
        // Reference + annotations only; never raw byte arrays.
        assert!(
            json.contains("\"image_ref\":\"/tmp/shot.png\""),
            "json: {json}"
        );
        let back: AnnotationCapture = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, capture);
    }
}
