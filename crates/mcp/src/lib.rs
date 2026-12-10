//! MCP connection management, catalog, auth and elicitation.
//!
//! * [`config`] — Cursor-compatible `mcpServers` config parsing and
//!   project-over-global merging.
//! * [`connection_manager`] — live stdio connections (`McpManager`).
//!   HTTP servers are refused until HTTP execution lands (see
//!   `redchats-rmcp-client::streamable_http`).
//! * [`catalog`] — flattened, server-tagged tool listing.
//! * [`auth`] — per-server header scoping for remote servers.
//! * [`binding`] — flat `server__tool` binding names.
//! * [`elicitation`] — server-initiated elicitation types (seam).
//! * [`apps`] — MCP Apps seam (docs only for now).

pub mod apps;
pub mod auth;
pub mod binding;
pub mod catalog;
pub mod config;
pub mod connection_manager;
pub mod elicitation;

pub use catalog::CatalogTool;
pub use config::{McpConfig, McpConfigError, McpServerConfig, McpTransport, merge_configs};
pub use connection_manager::{McpManager, McpManagerError};
