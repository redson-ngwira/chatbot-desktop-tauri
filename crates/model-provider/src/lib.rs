//! Model provider registry and resolution.
//!
//! [`ProviderRegistry`] stores [`redchats_model_provider_info::ProviderInfo`]
//! rows (bootstrappable from that crate's static table via
//! [`ProviderRegistry::with_builtins`]) and resolves a name plus
//! caller-supplied overrides into a [`ResolvedProvider`]. [`catalog`]
//! purely parses OpenAI-style model-list payloads into
//! [`ModelEntry`]s.
//!
//! This crate performs no network or environment access: base-URL
//! overrides and API keys arrive as arguments from the host, which
//! owns secret handling. Resolution fails only for unknown providers
//! (or malformed catalog payloads in [`catalog`]).

pub mod catalog;
pub mod registry;

pub use catalog::{ModelEntry, parse_models_response, parse_models_response_str};
pub use redchats_model_provider_info::ProviderInfo;
pub use registry::{ProviderError, ProviderRegistry, ResolvedProvider};
