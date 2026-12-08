//! Provider registry and resolution.
//!
//! A registry stores [`ProviderInfo`] rows keyed by name (sorted by
//! name, via `BTreeMap`). Resolution combines a stored default base
//! URL with caller-supplied overrides: the caller (host) reads any
//! environment/secret itself and passes the value in — this crate
//! never reads the environment, cookies, or files.

use std::collections::BTreeMap;

use redchats_model_provider_info::{ProviderInfo, providers};

/// Errors from registry operations.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum ProviderError {
    /// No provider is registered under the looked-up name.
    #[error("unknown provider: {name}")]
    UnknownProvider {
        /// The name that was looked up.
        name: String,
    },
    /// A provider with this name is already registered.
    #[error("duplicate provider: {name}")]
    DuplicateProvider {
        /// The conflicting name.
        name: String,
    },
    /// A provider was registered with an empty name.
    #[error("provider name must not be empty")]
    EmptyName,
    /// A model-catalog payload did not have the expected shape.
    #[error("malformed model catalog: {detail}")]
    MalformedCatalog {
        /// Human-readable detail about the wrong shape.
        detail: String,
    },
    /// Catalog text was not valid JSON.
    #[error("invalid catalog JSON: {detail}")]
    InvalidJson {
        /// The JSON parser's error message.
        detail: String,
    },
}

/// A provider resolved for one use: effective base URL plus the
/// caller-supplied key, if any.
///
/// The API key is redacted in `Debug` output so resolved values are
/// safe to log; access it via the field.
#[derive(Clone, PartialEq, Eq)]
pub struct ResolvedProvider {
    /// Provider name (the registered name, verbatim).
    pub name: String,
    /// Effective base URL: caller override when usable, else the
    /// registered default; trailing slashes stripped.
    pub base_url: String,
    /// Caller-supplied key, verbatim, when a non-empty one was given.
    pub api_key: Option<String>,
}

impl std::fmt::Debug for ResolvedProvider {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ResolvedProvider")
            .field("name", &self.name)
            .field("base_url", &self.base_url)
            .field("api_key", &self.api_key.as_ref().map(|_| "<redacted>"))
            .finish()
    }
}

/// Name-keyed provider registry. Listing is sorted by name.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ProviderRegistry {
    providers: BTreeMap<String, ProviderInfo>,
}

impl ProviderRegistry {
    /// An empty registry (no providers known until registered).
    pub fn new() -> Self {
        Self::default()
    }

    /// A registry pre-seeded with the static
    /// [`redchats_model_provider_info::providers`] table.
    pub fn with_builtins() -> Self {
        let mut registry = Self::new();
        for info in providers() {
            // The static table has unique, non-empty names by
            // construction (asserted in that crate's tests), so
            // registration cannot fail here.
            debug_assert!(registry.register(*info).is_ok());
        }
        registry
    }

    /// Register `info`. Fails on an empty name or a duplicate name;
    /// a failed registration leaves the registry unchanged.
    pub fn register(&mut self, info: ProviderInfo) -> Result<(), ProviderError> {
        if info.name.is_empty() {
            return Err(ProviderError::EmptyName);
        }
        if self.providers.contains_key(info.name) {
            return Err(ProviderError::DuplicateProvider {
                name: info.name.to_owned(),
            });
        }
        self.providers.insert(info.name.to_owned(), info);
        Ok(())
    }

    /// The stored info for `name`, if registered.
    #[must_use]
    pub fn get(&self, name: &str) -> Option<&ProviderInfo> {
        self.providers.get(name)
    }

    /// All registered providers, sorted by name.
    #[must_use]
    pub fn list(&self) -> Vec<&ProviderInfo> {
        self.providers.values().collect()
    }

    /// Resolve `name` to an effective base URL and key.
    ///
    /// - Unknown `name` → [`ProviderError::UnknownProvider`].
    /// - `override_base` wins when it is `Some` and non-empty after
    ///   trimming; otherwise the registered default is used. Either
    ///   way the result has trailing `/` stripped.
    /// - `env_key` is the caller-supplied key (the host reads the
    ///   environment; this crate does not). It is carried verbatim,
    ///   except that an empty string becomes `None`. A missing key
    ///   is *not* an error here even when the provider
    ///   `requires_key` — refusing to call is host policy at request
    ///   time, and resolution's only failure is an unknown provider.
    pub fn resolve(
        &self,
        name: &str,
        override_base: Option<&str>,
        env_key: Option<String>,
    ) -> Result<ResolvedProvider, ProviderError> {
        let info = self
            .get(name)
            .ok_or_else(|| ProviderError::UnknownProvider {
                name: name.to_owned(),
            })?;
        let base_url = override_base
            .map(str::trim)
            .filter(|base| !base.is_empty())
            .unwrap_or(info.base_url_default)
            .trim_end_matches('/')
            .to_owned();
        let api_key = env_key.filter(|key| !key.is_empty());
        Ok(ResolvedProvider {
            name: info.name.to_owned(),
            base_url,
            api_key,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builtins_are_seeded_and_listed_sorted() {
        let registry = ProviderRegistry::with_builtins();
        let names: Vec<&str> = registry.list().iter().map(|p| p.name).collect();
        assert_eq!(names, ["anthropic", "ollama", "openai-compatible"]);
        assert!(!registry.get("ollama").unwrap().requires_key);
        assert!(registry.get("nope").is_none());
    }

    #[test]
    fn register_rejects_duplicates_and_empty_names() {
        let mut registry = ProviderRegistry::with_builtins();
        let dupe = ProviderInfo {
            name: "ollama",
            base_url_default: "http://example.invalid",
            requires_key: false,
        };
        assert_eq!(
            registry.register(dupe),
            Err(ProviderError::DuplicateProvider {
                name: "ollama".into()
            })
        );
        // Failed registration did not overwrite the stored default.
        assert_eq!(
            registry.get("ollama").unwrap().base_url_default,
            "http://localhost:11434/v1"
        );

        let empty = ProviderInfo {
            name: "",
            base_url_default: "http://example.invalid",
            requires_key: false,
        };
        assert_eq!(registry.register(empty), Err(ProviderError::EmptyName));
    }

    #[test]
    fn register_then_list_sorted() {
        let mut registry = ProviderRegistry::new();
        assert!(registry.list().is_empty());
        registry
            .register(ProviderInfo {
                name: "zeta",
                base_url_default: "http://z.invalid",
                requires_key: false,
            })
            .unwrap();
        registry
            .register(ProviderInfo {
                name: "alpha",
                base_url_default: "http://a.invalid",
                requires_key: true,
            })
            .unwrap();
        let names: Vec<&str> = registry.list().iter().map(|p| p.name).collect();
        assert_eq!(names, ["alpha", "zeta"]);
    }

    #[test]
    fn resolve_uses_default_base_and_caller_key() {
        let registry = ProviderRegistry::with_builtins();
        let resolved = registry
            .resolve("anthropic", None, Some("sk-secret".into()))
            .unwrap();
        assert_eq!(resolved.name, "anthropic");
        assert_eq!(resolved.base_url, "https://api.anthropic.com/v1");
        assert_eq!(resolved.api_key.as_deref(), Some("sk-secret"));
        // Secrets must not leak through Debug logging.
        assert!(!format!("{resolved:?}").contains("sk-secret"));
    }

    #[test]
    fn resolve_override_wins_and_trailing_slashes_strip() {
        let registry = ProviderRegistry::with_builtins();
        let resolved = registry
            .resolve(
                "openai-compatible",
                Some(" https://proxy.example/v1// "),
                None,
            )
            .unwrap();
        assert_eq!(resolved.base_url, "https://proxy.example/v1");
        assert_eq!(resolved.api_key, None);
    }

    #[test]
    fn resolve_blank_override_falls_back_and_empty_key_is_none() {
        let registry = ProviderRegistry::with_builtins();
        let resolved = registry
            .resolve("ollama", Some("   "), Some(String::new()))
            .unwrap();
        assert_eq!(resolved.base_url, "http://localhost:11434/v1");
        assert_eq!(resolved.api_key, None);
        // Missing key for a key-requiring provider is not an error
        // at resolve time (documented host-policy split).
        let resolved = registry.resolve("anthropic", None, None).unwrap();
        assert_eq!(resolved.api_key, None);
    }

    #[test]
    fn resolve_unknown_provider_errors() {
        let registry = ProviderRegistry::with_builtins();
        assert_eq!(
            registry.resolve("nope", None, None),
            Err(ProviderError::UnknownProvider {
                name: "nope".into()
            })
        );
    }
}
