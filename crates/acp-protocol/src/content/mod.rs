//! Prompt content blocks.

use serde::{Deserialize, Serialize};

/// A single block of prompt content.
///
/// Serialized as an internally tagged object with a kebab-case `type`
/// tag, e.g. `{"type":"text","text":"hi"}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum ContentBlock {
    /// Plain text content.
    Text {
        /// The text payload.
        text: String,
    },
    /// Inline image content.
    Image {
        /// Base64-encoded image data.
        data: String,
        /// MIME type of the image, e.g. `image/png` (wire: `mimeType`).
        #[serde(rename = "mimeType")]
        mime_type: String,
    },
    /// An embedded text resource.
    Resource {
        /// URI identifying the resource.
        uri: String,
        /// Optional inline text of the resource; omitted when absent.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        text: Option<String>,
    },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn text_block_exact_json() {
        let block = ContentBlock::Text {
            text: "hi".to_string(),
        };
        assert_eq!(
            serde_json::to_string(&block).expect("serialize"),
            r#"{"type":"text","text":"hi"}"#
        );
    }

    #[test]
    fn image_block_roundtrip_and_kebab_tag() {
        let block = ContentBlock::Image {
            data: "aGVsbG8=".to_string(),
            mime_type: "image/png".to_string(),
        };
        let json = serde_json::to_string(&block).expect("serialize");
        assert!(json.contains(r#""type":"image""#), "{json}");
        assert!(json.contains(r#""mimeType":"image/png""#), "{json}");
        let back: ContentBlock = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, block);
    }

    #[test]
    fn resource_block_optional_text_roundtrip() {
        for block in [
            ContentBlock::Resource {
                uri: "file:///tmp/a.txt".to_string(),
                text: None,
            },
            ContentBlock::Resource {
                uri: "file:///tmp/a.txt".to_string(),
                text: Some("contents".to_string()),
            },
        ] {
            let json = serde_json::to_string(&block).expect("serialize");
            assert!(json.contains(r#""type":"resource""#), "{json}");
            let back: ContentBlock = serde_json::from_str(&json).expect("deserialize");
            assert_eq!(back, block);
        }
        let bare = ContentBlock::Resource {
            uri: "file:///tmp/a.txt".to_string(),
            text: None,
        };
        let json = serde_json::to_string(&bare).expect("serialize");
        assert!(!json.contains("\"text\""), "{json}");
    }
}
