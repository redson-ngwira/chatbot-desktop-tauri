//! Authentication methods and requests.

use serde::{Deserialize, Serialize};

/// An authentication method offered by an agent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AuthMethod {
    /// Method identifier used in `AuthenticateRequest`.
    pub id: String,
    /// Human-readable method name.
    pub name: String,
    /// Optional longer description; omitted when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

/// Request to authenticate with a chosen method.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthenticateRequest {
    /// Identifier of the chosen method (wire: `methodId`).
    pub method_id: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auth_roundtrip() {
        let method = AuthMethod {
            id: "oauth".to_string(),
            name: "OAuth".to_string(),
            description: None,
        };
        let json = serde_json::to_string(&method).expect("serialize");
        assert!(!json.contains("description"), "{json}");
        let back: AuthMethod = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, method);

        let described = AuthMethod {
            description: Some("Sign in with your provider".to_string()),
            ..method.clone()
        };
        let back: AuthMethod =
            serde_json::from_str(&serde_json::to_string(&described).expect("serialize"))
                .expect("deserialize");
        assert_eq!(back, described);

        let req = AuthenticateRequest {
            method_id: "oauth".to_string(),
        };
        let json = serde_json::to_string(&req).expect("serialize");
        assert_eq!(json, r#"{"methodId":"oauth"}"#);
        let back: AuthenticateRequest = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, req);
    }
}
