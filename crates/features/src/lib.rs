//! Feature flags.
//!
//! [`FlagStore`] is a small in-memory set of named boolean flags with
//! registered defaults. Undefined flags read as `false` via
//! [`FlagStore::get`] / [`FlagStore::enabled`]; [`FlagStore::flag`]
//! distinguishes "defined and false" from "never defined".
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).

use std::collections::HashMap;

/// In-memory feature-flag store with defaults registered up front.
///
/// Semantics:
///
/// - [`define`](FlagStore::define) registers a flag with its default
///   value. The first definition wins: defining an already-defined flag
///   (including one later changed via `set`) leaves its current value
///   untouched.
/// - [`set`](FlagStore::set) sets a flag's value. Setting an undefined
///   flag *defines* it on the spot, so it becomes visible to `flag()`.
/// - [`get`](FlagStore::get) / [`enabled`](FlagStore::enabled) return
///   `false` for undefined flags; [`flag`](FlagStore::flag) returns
///   `None` for them.
#[derive(Debug, Clone, Default)]
pub struct FlagStore {
    flags: HashMap<String, bool>,
}

impl FlagStore {
    /// Create an empty store with no flags defined.
    pub fn new() -> Self {
        Self::default()
    }

    /// Register `name` with `default` if it is not already defined.
    ///
    /// First definition wins — redefining a flag never overwrites its
    /// current value (see the type-level docs).
    pub fn define(&mut self, name: impl Into<String>, default: bool) {
        self.flags.entry(name.into()).or_insert(default);
    }

    /// Current value of `name`, or `false` if it was never defined.
    pub fn get(&self, name: &str) -> bool {
        self.flags.get(name).copied().unwrap_or(false)
    }

    /// Alias for [`get`](FlagStore::get).
    pub fn enabled(&self, name: &str) -> bool {
        self.get(name)
    }

    /// Current value of `name`, or `None` if it was never defined.
    pub fn flag(&self, name: &str) -> Option<bool> {
        self.flags.get(name).copied()
    }

    /// Whether `name` has been defined (via `define`, or implicitly
    /// via `set`).
    pub fn is_defined(&self, name: &str) -> bool {
        self.flags.contains_key(name)
    }

    /// Set `name` to `value`, defining it if it was not defined yet.
    pub fn set(&mut self, name: impl Into<String>, value: bool) {
        self.flags.insert(name.into(), value);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registered_defaults_are_returned() {
        let mut store = FlagStore::new();
        store.define("on-by-default", true);
        store.define("off-by-default", false);
        assert!(store.get("on-by-default"));
        assert!(store.enabled("on-by-default"));
        assert_eq!(store.flag("on-by-default"), Some(true));
        assert!(!store.get("off-by-default"));
        assert_eq!(store.flag("off-by-default"), Some(false));
    }

    #[test]
    fn undefined_flags_read_as_false_and_none() {
        let store = FlagStore::new();
        assert!(!store.get("nope"));
        assert!(!store.enabled("nope"));
        assert_eq!(store.flag("nope"), None);
        assert!(!store.is_defined("nope"));
    }

    #[test]
    fn set_updates_a_defined_flag() {
        let mut store = FlagStore::new();
        store.define("exp", false);
        store.set("exp", true);
        assert!(store.get("exp"));
        store.set("exp", false);
        assert!(!store.get("exp"));
    }

    #[test]
    fn set_defines_an_undefined_flag() {
        let mut store = FlagStore::new();
        store.set("ad-hoc", true);
        assert!(store.is_defined("ad-hoc"));
        assert_eq!(store.flag("ad-hoc"), Some(true));
        assert!(store.get("ad-hoc"));
    }

    #[test]
    fn redefine_preserves_current_value() {
        let mut store = FlagStore::new();
        store.define("exp", true);
        store.set("exp", false);
        store.define("exp", true);
        assert!(!store.get("exp"));
    }
}
