//! Session compaction request/response.

use serde::{Deserialize, Serialize};

/// Request to compact a session's context.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompactRequest {
    /// Session to compact (wire: `sessionId`).
    pub session_id: String,
}

/// Response to a compaction request.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompactResponse {
    /// Tokens freed by compaction (wire: `tokensSaved`).
    pub tokens_saved: u64,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compaction_roundtrip() {
        let req = CompactRequest {
            session_id: "s-1".to_string(),
        };
        let json = serde_json::to_string(&req).expect("serialize");
        assert_eq!(json, r#"{"sessionId":"s-1"}"#);
        let back: CompactRequest = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, req);

        let resp = CompactResponse { tokens_saved: 42 };
        let json = serde_json::to_string(&resp).expect("serialize");
        assert_eq!(json, r#"{"tokensSaved":42}"#);
        let back: CompactResponse = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, resp);
    }
}
