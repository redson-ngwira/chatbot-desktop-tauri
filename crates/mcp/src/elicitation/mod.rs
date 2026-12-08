//! Elicitation types — the seam for server-initiated elicitation.
//!
//! MCP servers may ask the client for structured input mid-task
//! (`elicitation/create`): a human-readable `message` plus a JSON
//! `schema` describing the values wanted, answered with
//! accept/decline/cancel. This module defines the request/response
//! types only. Handling server-initiated requests (the stdio transport
//! currently discards them while awaiting responses) and surfacing them
//! to the user lands in a later wave; these types are the contract that
//! wave will implement against, so they are not wire-complete beyond
//! what the spec fixes today.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// A server asking the user for structured input.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ElicitationRequest {
    /// JSON-RPC id of the server-initiated request, verbatim (string or
    /// number per JSON-RPC; the future handler must echo it back).
    pub id: Value,
    /// Server that issued the request.
    pub server: String,
    /// Human-readable prompt shown to the user.
    pub message: String,
    /// JSON schema for the requested values (`requestedSchema` on the
    /// wire), kept verbatim for the future form renderer.
    #[serde(rename = "requestedSchema")]
    pub schema: Value,
}

/// The user's answer to an [`ElicitationRequest`].
///
/// Serialises in the MCP `ElicitResult` shape: `{"action": "accept",
/// "content": {…}}`, `{"action": "decline"}` or `{"action": "cancel"}`.
/// (The Rust field is named `values`; the wire field is `content`, per
/// spec.)
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "action", rename_all = "lowercase")]
pub enum ElicitationResponse {
    /// User supplied the requested values.
    Accept {
        /// Submitted values, keyed by schema field name.
        #[serde(rename = "content")]
        values: BTreeMap<String, Value>,
    },
    /// User refused to provide the input; the server may continue
    /// without it.
    Decline,
    /// User dismissed the prompt; the server should treat the operation
    /// as aborted by the user.
    Cancel,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn response_serialises_in_mcp_wire_shape() {
        let accept = ElicitationResponse::Accept {
            values: BTreeMap::from([("name".to_string(), serde_json::json!("Ada"))]),
        };
        let wire = serde_json::to_value(&accept).expect("serialise");
        assert_eq!(wire["action"], "accept");
        assert_eq!(wire["content"]["name"], "Ada");

        let decline = serde_json::to_value(ElicitationResponse::Decline).expect("serialise");
        assert_eq!(decline, serde_json::json!({"action": "decline"}));

        let roundtrip: ElicitationResponse = serde_json::from_value(wire).expect("deserialise");
        assert_eq!(roundtrip, accept);
    }
}
