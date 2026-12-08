//! Subagent tasks spawned by an agent.

use serde::{Deserialize, Serialize};

/// A task delegated to a subagent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubagentTask {
    /// Task identifier.
    pub id: String,
    /// Human-readable task description.
    pub description: String,
    /// Session the subagent is running in, when known (wire: `sessionId`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub session_id: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn subagent_task_roundtrip() {
        let task = SubagentTask {
            id: "sub-1".to_string(),
            description: "Research X".to_string(),
            session_id: None,
        };
        let json = serde_json::to_string(&task).expect("serialize");
        assert!(!json.contains("sessionId"), "{json}");
        let back: SubagentTask = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, task);

        let running = SubagentTask {
            session_id: Some("s-9".to_string()),
            ..task.clone()
        };
        let json = serde_json::to_string(&running).expect("serialize");
        assert!(json.contains(r#""sessionId":"s-9""#), "{json}");
        let back: SubagentTask = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, running);
    }
}
