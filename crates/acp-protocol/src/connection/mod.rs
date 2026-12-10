//! Connection handshake and session opening.

use serde::{Deserialize, Serialize};

/// Capabilities advertised by the client during initialization.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ClientCapabilities {
    /// Whether the client accepts streamed updates.
    pub streaming: bool,
}

/// Initial handshake request sent by the client.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InitializeRequest {
    /// Protocol version spoken by the client (wire: `protocolVersion`).
    pub protocol_version: u64,
    /// Client capabilities.
    pub capabilities: ClientCapabilities,
}

/// Identity of an agent, reported during initialization.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AgentInfo {
    /// Agent name.
    pub name: String,
    /// Agent version.
    pub version: String,
}

/// Initial handshake response sent by the agent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InitializeResponse {
    /// Protocol version spoken by the agent (wire: `protocolVersion`).
    pub protocol_version: u64,
    /// Agent identity.
    pub agent: AgentInfo,
}

/// Request to open a new session. Currently carries no fields.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct SessionOpen {}

/// Information about an opened session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SessionInfo {
    /// Session identifier.
    pub id: String,
    /// Working directory for the session.
    pub cwd: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn initialize_roundtrip() {
        let req = InitializeRequest {
            protocol_version: 1,
            capabilities: ClientCapabilities { streaming: true },
        };
        let json = serde_json::to_string(&req).expect("serialize");
        assert!(json.contains(r#""protocolVersion":1"#), "{json}");
        let back: InitializeRequest = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, req);

        // `streaming` defaults to false when omitted.
        let minimal: InitializeRequest =
            serde_json::from_str(r#"{"protocolVersion":1,"capabilities":{}}"#)
                .expect("deserialize");
        assert!(!minimal.capabilities.streaming);
    }

    #[test]
    fn initialize_response_and_session_roundtrip() {
        let resp = InitializeResponse {
            protocol_version: 1,
            agent: AgentInfo {
                name: "redchats-agent".to_string(),
                version: "0.1.0".to_string(),
            },
        };
        let json = serde_json::to_string(&resp).expect("serialize");
        assert!(
            json.contains(r#""agent":{"name":"redchats-agent""#),
            "{json}"
        );
        let back: InitializeResponse = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, resp);

        assert_eq!(
            serde_json::to_string(&SessionOpen {}).expect("serialize"),
            "{}"
        );
        let info = SessionInfo {
            id: "s-1".to_string(),
            cwd: "/tmp/work".to_string(),
        };
        let back: SessionInfo =
            serde_json::from_str(&serde_json::to_string(&info).expect("serialize"))
                .expect("deserialize");
        assert_eq!(back, info);
    }
}
