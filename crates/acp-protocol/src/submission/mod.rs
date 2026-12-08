//! Prompt submission request/response.

use crate::content::ContentBlock;
use serde::{Deserialize, Serialize};

/// Request to run a prompt against a session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PromptRequest {
    /// Session the prompt belongs to (wire: `sessionId`).
    pub session_id: String,
    /// Ordered content blocks forming the prompt.
    pub prompt: Vec<ContentBlock>,
}

/// Response to a completed prompt.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PromptResponse {
    /// Why the prompt stopped, e.g. `end_turn` (wire: `stopReason`).
    pub stop_reason: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prompt_roundtrip() {
        let req = PromptRequest {
            session_id: "s-1".to_string(),
            prompt: vec![
                ContentBlock::Text {
                    text: "hello".to_string(),
                },
                ContentBlock::Resource {
                    uri: "file:///x".to_string(),
                    text: None,
                },
            ],
        };
        let json = serde_json::to_string(&req).expect("serialize");
        assert!(json.contains(r#""sessionId":"s-1""#), "{json}");
        let back: PromptRequest = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, req);

        let resp = PromptResponse {
            stop_reason: "end_turn".to_string(),
        };
        let json = serde_json::to_string(&resp).expect("serialize");
        assert_eq!(json, r#"{"stopReason":"end_turn"}"#);
        let back: PromptResponse = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, resp);
    }
}
