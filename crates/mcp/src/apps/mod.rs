//! MCP Apps seam.
//!
//! The MCP Apps extension lets servers return interactive UI resources
//! (HTML views rendered alongside a tool result) next to structured
//! content. This crate deliberately defines no apps types yet: the
//! catalog/connection surface above is the seam such resources would
//! hang off (a future `ui://` resource listing on `CatalogTool`
//! siblings, rendered by the host's preview surface, never by this
//! crate). Keeping this module doc-only prevents a fake half-protocol
//! from ossifying before the host preview transport exists.
