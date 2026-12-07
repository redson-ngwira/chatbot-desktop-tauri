//! Code-mode host adapters (RP-F): thin Tauri command wrappers over
//! the `code-core`/`code-review`/`code-search`/`code-vcs` crates and
//! the fresh host `checks` modules. Command bodies live in the
//! owning adapter file; `lib.rs` is the single registration home.
//! Cookies never enter this tree: account scoping is the explicit
//! `account` argument, journal bytes never cross the bridge beyond
//! the RP-A2 verdict/DTO surfaces in `protocol`.

pub mod actuation;
pub mod checks;
pub mod context;
pub mod execution;
pub mod extensions;
pub mod files;
pub mod git;
pub mod host;
pub mod observability;
pub mod projects;
pub mod protocol;
pub mod search;
pub mod spill;
pub mod state;
