//! ACP host negotiation (RP-U4; p6 patterns 1/2/5): capability
//! negotiation both ways with omitted = unsupported, unknown updates
//! preserved generically with their raw payload, and thread-kind
//! recorded host-side mirroring session D1-8. Availability
//! (negotiated capability) != approval (per-call permission remains
//! the caller's ticket path) != sandbox (OS confinement is separate).
//! ACP wire formats beyond negotiation — registry/marketplace — are
//! REJECTED (p6 pattern 13): borrow invariants, keep Tauri
//! commands/storage/journal. No real external agent is spawned by
//! tests; the adapter sits behind scripted fake-agent fixtures.

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

/// ACP protocol version offered at `initialize` (v1 shape per p6 map).
pub const ACP_PROTOCOL_VERSION: &str = "1";

/// Thread-kind axis (p6 pattern 1): the three kinds differ in auth,
/// tools, history and permissions and must never be conflated.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AcpThreadKind {
    #[default]
    Native,
    ExternalAcp,
    TerminalPty,
}

/// Agent capabilities whose absence the negotiation reports. Omitted
/// means unsupported, never assumed.
pub const KNOWN_AGENT_CAPABILITIES: &[&str] = &[
    "loadSession",
    "promptCapabilities.image",
    "promptCapabilities.audio",
    "promptCapabilities.embeddedContext",
    "mcpCapabilities.http",
    "mcpCapabilities.sse",
    "auth.logout",
];

/// Result of capability negotiation (both directions recorded;
/// `unsupported` names every known capability the agent omitted).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AcpNegotiation {
    pub protocol_version: String,
    pub agent_capabilities: Value,
    pub client_capabilities: Value,
    pub unsupported: Vec<String>,
}

impl AcpNegotiation {
    /// True iff the agent offered `dotted` capability (omitted or
    /// false = unsupported). Availability only — not approval.
    pub fn agent_supports(&self, dotted: &str) -> bool {
        capability_present(&self.agent_capabilities, dotted)
    }
}

/// Walk a dotted capability path; present means a non-`false` value
/// (`true` or an object) at the leaf.
pub fn capability_present(caps: &Value, dotted: &str) -> bool {
    let mut cur = caps;
    for part in dotted.split('.') {
        let Some(next) = cur.get(part) else {
            return false;
        };
        cur = next;
    }
    !matches!(cur, Value::Bool(false) | Value::Null)
}

/// Capabilities this host offers as the ACP client (v1 shape).
/// Deliberately narrow: plan display + read-back only; no terminal
/// or write authority is offered to external agents by default.
pub fn default_client_capabilities() -> Value {
    json!({
        "fs": {"readTextFile": true, "writeTextFile": false},
        "terminal": false,
        "plan": true,
        "elicitation": false,
    })
}

/// Negotiate from a scripted/real `initialize` response. Missing
/// `protocolVersion` is a hard refusal; missing capabilities are
/// reported per-capability as unsupported (graceful absence).
pub fn negotiate(
    client_capabilities: Value,
    agent_initialize: &Value,
) -> Result<AcpNegotiation, String> {
    let version = agent_initialize
        .get("protocolVersion")
        .and_then(Value::as_str)
        .filter(|v| !v.is_empty())
        .ok_or_else(|| "acp agent initialize missing protocolVersion".to_owned())?;
    let agent_capabilities = agent_initialize
        .get("agentCapabilities")
        .cloned()
        .unwrap_or_else(|| json!({}));
    let unsupported = KNOWN_AGENT_CAPABILITIES
        .iter()
        .filter(|cap| !capability_present(&agent_capabilities, cap))
        .map(|cap| (*cap).to_owned())
        .collect();
    Ok(AcpNegotiation {
        protocol_version: version.to_owned(),
        agent_capabilities,
        client_capabilities,
        unsupported,
    })
}

/// Line-delimited JSON-RPC 2.0 transport seam (stdio in production;
/// scripted fake agents in tests).
pub trait AcpTransport {
    fn request(&mut self, method: &str, params: Value) -> Result<Value, String>;
    fn notify(&mut self, method: &str, params: Value) -> Result<(), String>;
}

/// Run `initialize` against an agent transport and negotiate.
/// Spawn/approval/sandbox decisions stay with the caller: a
/// successful negotiation grants nothing by itself.
pub fn negotiate_with<T: AcpTransport>(
    transport: &mut T,
    client_capabilities: Value,
) -> Result<AcpNegotiation, String> {
    let response = transport.request(
        "initialize",
        json!({
            "protocolVersion": ACP_PROTOCOL_VERSION,
            "clientCapabilities": client_capabilities.clone(),
            "clientInfo": {"name": "redchats-desktop", "version": "0.1.0"},
        }),
    )?;
    negotiate(client_capabilities, &response)
}

/// `session/update` kinds this host renders specifically; anything
/// else is preserved generically (p6 pattern 2).
pub const KNOWN_UPDATE_KINDS: &[&str] = &[
    "user_message_chunk",
    "agent_message_chunk",
    "agent_thought_chunk",
    "tool_call",
    "tool_call_update",
    "plan",
    "available_commands_update",
    "current_mode_update",
    "usage_update",
];

/// One `session/update` notification with its raw payload preserved
/// verbatim (unknown kinds round-trip untouched).
#[derive(Debug, Clone, PartialEq)]
pub struct AcpUpdate {
    pub kind: String,
    pub raw: Value,
}

impl AcpUpdate {
    pub fn is_known(&self) -> bool {
        KNOWN_UPDATE_KINDS.contains(&self.kind.as_str())
    }
}

/// Parse one raw update notification. The `sessionUpdate` field
/// names the kind (missing = `unknown`); `raw` always survives.
pub fn parse_update(raw: Value) -> AcpUpdate {
    // Wire shape nests the update under `update`; flattened params
    // carry `sessionUpdate` at the top level. Both are accepted.
    let kind = raw
        .get("sessionUpdate")
        .and_then(Value::as_str)
        .or_else(|| {
            raw.get("update")
                .and_then(|u| u.get("sessionUpdate"))
                .and_then(Value::as_str)
        })
        .unwrap_or("unknown")
        .to_owned();
    AcpUpdate { kind, raw }
}

/// Host-side thread record mirroring session D1-8: kind plus the
/// negotiation result for external agents (None for native).
#[derive(Debug, Clone, PartialEq)]
pub struct AcpThreadRecord {
    pub kind: AcpThreadKind,
    pub negotiation: Option<AcpNegotiation>,
}

impl AcpThreadRecord {
    pub fn native() -> Self {
        Self {
            kind: AcpThreadKind::Native,
            negotiation: None,
        }
    }
    pub fn external(negotiation: AcpNegotiation) -> Self {
        Self {
            kind: AcpThreadKind::ExternalAcp,
            negotiation: Some(negotiation),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Scripted fake ACP agent (initialize/version/caps exchange).
    struct FakeAgent {
        initialize: Value,
    }
    impl AcpTransport for FakeAgent {
        fn request(&mut self, method: &str, _params: Value) -> Result<Value, String> {
            assert_eq!(method, "initialize");
            Ok(self.initialize.clone())
        }
        fn notify(&mut self, _method: &str, _params: Value) -> Result<(), String> {
            Ok(())
        }
    }

    #[test]
    fn negotiation_reports_every_omitted_capability() {
        let mut agent = FakeAgent {
            initialize: json!({
                "protocolVersion": "1",
                "agentCapabilities": {
                    "loadSession": true,
                    "promptCapabilities": {"image": true},
                },
            }),
        };
        let neg = negotiate_with(&mut agent, default_client_capabilities()).unwrap();
        assert_eq!(neg.protocol_version, "1");
        assert!(neg.agent_supports("loadSession"));
        assert!(neg.agent_supports("promptCapabilities.image"));
        assert!(
            !neg.agent_supports("promptCapabilities.audio"),
            "omitted = unsupported"
        );
        assert!(neg.unsupported.contains(&"mcpCapabilities.http".to_owned()));
        assert!(neg.unsupported.contains(&"auth.logout".to_owned()));
        let record = AcpThreadRecord::external(neg);
        assert_eq!(record.kind, AcpThreadKind::ExternalAcp);
        assert_eq!(AcpThreadRecord::native().kind, AcpThreadKind::Native);
        assert_eq!(
            serde_json::to_string(&AcpThreadKind::TerminalPty).unwrap(),
            "\"terminal-pty\""
        );
        assert_eq!(
            serde_json::to_string(&AcpThreadKind::ExternalAcp).unwrap(),
            "\"external-acp\""
        );
    }

    #[test]
    fn missing_protocol_version_is_refused_and_empty_caps_all_unsupported() {
        let mut agent = FakeAgent {
            initialize: json!({"agentCapabilities": {}}),
        };
        assert!(negotiate_with(&mut agent, json!({})).is_err());
        let neg = negotiate(json!({}), &json!({"protocolVersion": "1"})).unwrap();
        assert_eq!(neg.unsupported.len(), KNOWN_AGENT_CAPABILITIES.len());
        assert!(!neg.agent_supports("loadSession"));
    }

    #[test]
    fn unknown_update_round_trips_verbatim() {
        let raw = json!({
            "sessionId": "s1",
            "update": {"sessionUpdate": "future_widget_update", "payload": {"x": [1, 2, {"deep": true}]}},
        });
        let mut probe = raw.clone();
        // Kind lives under `update` in the wire shape; also accept top-level.
        let parsed = parse_update(raw.clone());
        assert_eq!(parsed.raw, raw, "raw payload preserved exactly");
        assert!(!parsed.is_known());
        // Top-level sessionUpdate form (notification params flattened).
        let flat = json!({"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "hi"}});
        let parsed = parse_update(flat.clone());
        assert!(parsed.is_known());
        assert_eq!(parsed.kind, "agent_message_chunk");
        assert_eq!(
            serde_json::to_string(&parsed.raw).unwrap(),
            serde_json::to_string(&flat).unwrap()
        );
        assert!(probe.is_object());
        probe["update"]["sessionUpdate"] = json!("future_widget_update");
        let nested = parse_update(probe);
        assert_eq!(nested.kind, "future_widget_update");
        assert!(!nested.is_known(), "future kinds stay generic, raw intact");
    }
}
