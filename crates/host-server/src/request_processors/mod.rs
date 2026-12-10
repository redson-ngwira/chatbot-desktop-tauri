//! request_processors — one module per method family.
//!
//! Wired today: [`thread_processor`] (`thread/list|create|messages`)
//! and [`account_processor`] (`ping`). [`remote_control_processor`],
//! [`apps_processor`] and [`plugins`] are reserved doc-only seams;
//! the crate-root dispatch does not route to them.

pub mod account_processor;
pub mod apps_processor;
pub mod plugins;
pub mod remote_control_processor;
pub mod thread_processor;
