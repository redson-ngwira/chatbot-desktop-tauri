//! Elicitation: structured input requested from the user.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Request for the user to supply structured input.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ElicitationCreate {
    /// Human-readable prompt shown to the user.
    pub message: String,
    /// JSON Schema describing the requested input.
    pub schema: Value,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn elicitation_roundtrip() {
        let create = ElicitationCreate {
            message: "Which model?".to_string(),
            schema: serde_json::json!({
                "type": "object",
                "properties": { "model": { "type": "string" } },
                "required": ["model"]
            }),
        };
        let json = serde_json::to_string(&create).expect("serialize");
        let back: ElicitationCreate = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, create);
    }
}
