//! Configuration loading and layering.
//!
//! [`AgentConfig`] is the (currently small) agent configuration shape.
//! [`load_layered`] merges JSON layers from disk in order — later layers
//! win per field, the `allowlist` array is replaced rather than
//! concatenated, missing files are skipped, and fields no layer mentions
//! keep their defaults. See the [`loading`] and [`layering`] modules for
//! the exact rules, and [`ConfigError`] for the typed failures.
//!
//! The JSON-Schema twin of this shape lives in the separate
//! `redchats-config-schema` crate, which this crate deliberately does
//! not depend on; the schema hard-codes the same field names and is kept
//! in sync by hand (see its crate docs).
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).

pub mod layering;
pub mod loading;

pub use layering::merge_values;
pub use loading::{load_layered, read_layer};

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Layer-envelope `"version"` this crate understands.
pub const SUPPORTED_VERSION: u64 = 1;

/// How much autonomy the agent has to run commands unattended.
///
/// Mirrors the run modes in Cursor's agent settings, where Auto-review
/// has been the default since 3.6: the agent reviews its own proposed
/// commands, and anything outside the allowlist needs approval.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ApprovalMode {
    /// Agent reviews its own commands; non-allowlisted ones need approval.
    #[default]
    AutoReview,
    /// Only allowlisted commands run without approval.
    Allowlist,
    /// Run everything without approval.
    RunEverything,
}

impl ApprovalMode {
    /// Stable lowercase-kebab spelling (matches the serde form).
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::AutoReview => "auto-review",
            Self::Allowlist => "allowlist",
            Self::RunEverything => "run-everything",
        }
    }

    /// Parse the stable wire spelling ([`ApprovalMode::as_str`]).
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "auto-review" => Some(Self::AutoReview),
            "allowlist" => Some(Self::Allowlist),
            "run-everything" => Some(Self::RunEverything),
            _ => None,
        }
    }
}

/// Agent configuration.
///
/// Serializes with camelCase field names (`approvalMode`, ...). Missing
/// fields deserialize from [`AgentConfig::default`], which is what makes
/// partial layered JSON work: a layer only states the fields it changes.
///
/// Sync obligation: `redchats-config-schema` hard-codes these field
/// names, enum values and defaults in its JSON Schema. Change them here
/// and update the schema (and its `SCHEMA_VERSION`) in the same change.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AgentConfig {
    /// Model identifier, if one is pinned by config.
    pub model: Option<String>,
    /// Autonomy mode for running commands.
    pub approval_mode: ApprovalMode,
    /// Run commands inside a sandbox where supported. Defaults to `true`;
    /// only set this to `false` deliberately.
    pub sandbox: bool,
    /// Commands allowed to run without approval in `Allowlist` /
    /// `AutoReview` modes. Replaced wholesale by later config layers.
    pub allowlist: Vec<String>,
}

impl Default for AgentConfig {
    fn default() -> Self {
        Self {
            model: None,
            approval_mode: ApprovalMode::AutoReview,
            sandbox: true,
            allowlist: Vec::new(),
        }
    }
}

/// Failures while loading layered config. Every variant that concerns a
/// specific layer file carries that file's path.
#[derive(Debug, Error)]
pub enum ConfigError {
    /// A layer path exists but could not be read (other than not-found,
    /// which layering treats as "skip this layer").
    #[error("failed to read config layer {path:?}: {source}")]
    Read {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    /// A layer file is not valid JSON.
    #[error("invalid JSON in config layer {path:?}: {source}")]
    Parse {
        path: PathBuf,
        #[source]
        source: serde_json::Error,
    },
    /// A layer file's top level is not a JSON object.
    #[error("config layer {path:?} is not a JSON object")]
    NotObject { path: PathBuf },
    /// A layer's envelope `version` is not one this crate understands.
    #[error(
        "unsupported config version in layer {path:?}: found {found}, supported {supported}"
    )]
    UnsupportedVersion {
        path: PathBuf,
        /// The offending version value, rendered as JSON.
        found: String,
        supported: u64,
    },
    /// The merged layers do not deserialize into [`AgentConfig`]
    /// (e.g. an unknown `approvalMode` or a wrongly-typed field).
    #[error("invalid layered config: {source}")]
    Invalid {
        #[source]
        source: serde_json::Error,
    },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_are_auto_review_sandboxed_with_no_model() {
        let config = AgentConfig::default();
        assert_eq!(config.model, None);
        assert_eq!(config.approval_mode, ApprovalMode::AutoReview);
        assert!(config.sandbox);
        assert!(config.allowlist.is_empty());
    }

    #[test]
    fn serializes_camel_case_with_kebab_enum_values() {
        let config = AgentConfig {
            model: Some("m1".to_string()),
            approval_mode: ApprovalMode::RunEverything,
            sandbox: false,
            allowlist: vec!["cargo".to_string()],
        };
        let value = serde_json::to_value(&config).expect("serialize");
        assert_eq!(value["model"], "m1");
        assert_eq!(value["approvalMode"], "run-everything");
        assert_eq!(value["sandbox"], false);
        assert_eq!(value["allowlist"], serde_json::json!(["cargo"]));

        for (mode, text) in [
            (ApprovalMode::AutoReview, "auto-review"),
            (ApprovalMode::Allowlist, "allowlist"),
            (ApprovalMode::RunEverything, "run-everything"),
        ] {
            assert_eq!(
                serde_json::to_value(mode).expect("serialize mode"),
                serde_json::json!(text)
            );
            let roundtrip: ApprovalMode =
                serde_json::from_value(serde_json::json!(text)).expect("deserialize mode");
            assert_eq!(roundtrip, mode);
        }
    }

    #[test]
    fn missing_fields_deserialize_from_defaults() {
        let config: AgentConfig =
            serde_json::from_value(serde_json::json!({"model": "m1"})).expect("deserialize");
        assert_eq!(config.model.as_deref(), Some("m1"));
        assert_eq!(config.approval_mode, ApprovalMode::AutoReview);
        assert!(config.sandbox);
        assert!(config.allowlist.is_empty());
    }
}
