//! File diff changes proposed by an agent.

use serde::{Deserialize, Serialize};

/// A single proposed change to a file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffChange {
    /// Path of the changed file.
    pub path: String,
    /// Text being replaced (wire: `oldText`).
    pub old_text: String,
    /// Replacement text (wire: `newText`).
    pub new_text: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn diff_change_roundtrip() {
        let change = DiffChange {
            path: "src/lib.rs".to_string(),
            old_text: "old".to_string(),
            new_text: "new".to_string(),
        };
        let json = serde_json::to_string(&change).expect("serialize");
        assert!(json.contains(r#""oldText":"old""#), "{json}");
        assert!(json.contains(r#""newText":"new""#), "{json}");
        let back: DiffChange = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, change);
    }
}
