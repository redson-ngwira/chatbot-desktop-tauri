//! Model catalog management and caching.
//!
//! Owns [`ModelCache`]: the last fetched [`ModelEntry`] list, its
//! fetch stamp, and pure staleness checks against a caller-supplied
//! clock. Fetching (network), persistence, and scheduling refreshes
//! are host responsibilities; this crate only stores and ages what
//! it is given.

pub mod cache;

pub use cache::ModelCache;
