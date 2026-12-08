//! Plugin host runtime and verification.
//!
//! [`runtime::PluginHost`] is an in-memory registry: loading a plugin
//! directory verifies its manifest, entry file and optional
//! `plugin.sha256` checksum (see [`verification`]) and registers it
//! enabled, but never executes plugin code. Enable/disable state is
//! in-memory only; disabled plugins remain listed, marked disabled.

pub mod runtime;
pub mod verification;

pub use runtime::{HostError, ListedPlugin, LoadedPlugin, PluginHost};
pub use verification::VerificationError;
