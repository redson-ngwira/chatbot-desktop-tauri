//! File mentions attached to a prompt.

use serde::{Deserialize, Serialize};

/// A mention of a region of a file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Mention {
    /// Path of the mentioned file.
    pub path: String,
    /// First line of the mention, 1-based (wire: `startLine`).
    pub start_line: u32,
    /// Last line of the mention, 1-based (wire: `endLine`).
    pub end_line: u32,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mention_roundtrip() {
        let mention = Mention {
            path: "src/lib.rs".to_string(),
            start_line: 10,
            end_line: 20,
        };
        let json = serde_json::to_string(&mention).expect("serialize");
        assert!(json.contains(r#""startLine":10"#), "{json}");
        assert!(json.contains(r#""endLine":20"#), "{json}");
        let back: Mention = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, mention);
    }
}
