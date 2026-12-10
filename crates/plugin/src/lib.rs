//! Plugin manifest and archive handling.
//!
//! Defines the `plugin.json` manifest ([`manifest::PluginManifest`]) and a
//! dependency-free walker listing a plugin directory's files
//! ([`archive::list_plugin_files`]). Verification and registration of
//! loaded plugins live in the `redchats-plugin-host` crate.

pub mod archive;
pub mod manifest;

pub use archive::{ArchiveError, list_plugin_files};
pub use manifest::{ManifestError, PluginManifest};
