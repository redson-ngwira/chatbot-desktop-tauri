//! Configuration schema definitions.
//!
//! Provides [`agent_config_schema`]: a hand-written JSON Schema (draft
//! 2020-12) describing the `AgentConfig` shape loaded by the
//! `redchats-config` crate.
//!
//! Sync obligation: this schema hard-codes `AgentConfig`'s field names,
//! `approvalMode` enum values and defaults. `redchats-config`
//! deliberately does *not* depend on this crate (the schema is a
//! published contract for tooling, not a runtime dependency), so the
//! duplication is maintained by hand: whenever `AgentConfig` changes in
//! `redchats-config`, update the schema below and bump
//! [`SCHEMA_VERSION`] in the same change.
//!
//! The schema describes the `AgentConfig` payload itself
//! (`additionalProperties: false`). A config *layer file* may also carry
//! a `"version"` envelope field; the loader validates and strips that
//! field before deserializing into `AgentConfig`, so it intentionally
//! does not appear here.
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).

/// Version of the schema returned by [`agent_config_schema`].
///
/// Bump together with any change to the schema's properties, enum
/// values or defaults (and keep it aligned with the `version`
/// envelope accepted by `redchats-config`).
pub const SCHEMA_VERSION: u64 = 1;

/// JSON Schema (draft 2020-12) describing `AgentConfig`.
///
/// Field names are camelCase and every field is optional: missing
/// fields fall back to `AgentConfig::default()` in `redchats-config`
/// (`approvalMode: "auto-review"`, `sandbox: true`, `model: null`,
/// `allowlist: []`).
pub fn agent_config_schema() -> &'static str {
    AGENT_CONFIG_SCHEMA
}

const AGENT_CONFIG_SCHEMA: &str = r#"{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "AgentConfig",
  "description": "Agent configuration loaded by redchats-config. Field names, enum values and defaults mirror redchats_config::AgentConfig; keep in sync by hand.",
  "type": "object",
  "additionalProperties": false,
  "properties": {
    "model": {
      "type": ["string", "null"],
      "description": "Model identifier, if one is pinned by config.",
      "default": null
    },
    "approvalMode": {
      "type": "string",
      "description": "Autonomy mode for running commands.",
      "enum": ["auto-review", "allowlist", "run-everything"],
      "default": "auto-review"
    },
    "sandbox": {
      "type": "boolean",
      "description": "Run commands inside a sandbox where supported.",
      "default": true
    },
    "allowlist": {
      "type": "array",
      "description": "Commands allowed to run without approval. Replaced wholesale by later config layers.",
      "items": { "type": "string" },
      "default": []
    }
  }
}"#;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn schema_is_valid_json_with_all_agent_config_fields() {
        let value: serde_json::Value =
            serde_json::from_str(agent_config_schema()).expect("schema must be valid JSON");
        assert_eq!(value["type"], "object");
        let properties = value["properties"]
            .as_object()
            .expect("schema must declare properties");
        for field in ["model", "approvalMode", "sandbox", "allowlist"] {
            assert!(properties.contains_key(field), "missing field {field}");
        }
        assert_eq!(properties["model"]["default"], serde_json::Value::Null);
        assert_eq!(properties["sandbox"]["default"], true);
        assert_eq!(
            properties["approvalMode"]["enum"],
            serde_json::json!(["auto-review", "allowlist", "run-everything"])
        );
        assert_eq!(properties["approvalMode"]["default"], "auto-review");
        assert_eq!(properties["allowlist"]["default"], serde_json::json!([]));
    }

    #[test]
    fn schema_version_is_one() {
        assert_eq!(SCHEMA_VERSION, 1);
    }
}
