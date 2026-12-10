//! Static model/provider metadata.
//!
//! A constants-only table of well-known provider defaults: name,
//! default base URL, and whether an API key is required. Nothing here
//! is fetched, probed, or read from the environment — whether a given
//! provider actually serves an OpenAI-compatible chat endpoint at the
//! listed base URL is *not* verified by this crate (no live calls are
//! made); the URL is the provider's conventional default base, offered
//! as the value a registry falls back to when the caller supplies no
//! override.

/// Static metadata for one model provider.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ProviderInfo {
    /// Registry name, e.g. `openai-compatible`.
    pub name: &'static str,
    /// Default base URL (no trailing path beyond the version prefix).
    pub base_url_default: &'static str,
    /// Whether requests to this provider conventionally need an API key.
    pub requires_key: bool,
}

/// The static provider table, in declaration order.
static PROVIDERS: &[ProviderInfo] = &[
    ProviderInfo {
        name: "openai-compatible",
        base_url_default: "https://api.openai.com/v1",
        requires_key: true,
    },
    ProviderInfo {
        name: "anthropic",
        base_url_default: "https://api.anthropic.com/v1",
        requires_key: true,
    },
    ProviderInfo {
        name: "ollama",
        base_url_default: "http://localhost:11434/v1",
        requires_key: false,
    },
];

/// All statically known providers.
#[must_use]
pub fn providers() -> &'static [ProviderInfo] {
    PROVIDERS
}

/// Look up one provider by exact name.
#[must_use]
pub fn provider(name: &str) -> Option<&'static ProviderInfo> {
    PROVIDERS.iter().find(|info| info.name == name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn table_has_the_three_documented_providers() {
        let names: Vec<&str> = providers().iter().map(|p| p.name).collect();
        assert_eq!(names, ["openai-compatible", "anthropic", "ollama"]);
    }

    #[test]
    fn defaults_and_key_requirements_are_the_documented_ones() {
        let openai = provider("openai-compatible").unwrap();
        assert_eq!(openai.base_url_default, "https://api.openai.com/v1");
        assert!(openai.requires_key);

        let anthropic = provider("anthropic").unwrap();
        assert_eq!(anthropic.base_url_default, "https://api.anthropic.com/v1");
        assert!(anthropic.requires_key);

        // A local Ollama server conventionally needs no key.
        let ollama = provider("ollama").unwrap();
        assert_eq!(ollama.base_url_default, "http://localhost:11434/v1");
        assert!(!ollama.requires_key);
    }

    #[test]
    fn unknown_provider_is_none() {
        assert!(provider("nope").is_none());
        assert!(provider("").is_none());
        // Lookup is exact; no case folding is promised.
        assert!(provider("OpenAI-Compatible").is_none());
    }
}
