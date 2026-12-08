//! Redchats backend client — pure request builders and parsers.
//!
//! This wave executes **no HTTP**. [`BackendClient`] only turns a
//! caller-supplied `base_url` plus a path into a `(url, headers)`
//! pair, and [`catalog`]/[`usage`] only parse JSON values. A host
//! transport injected later owns cookies/`reqwest` execution — the
//! same split the current desktop client uses, where the Rust host
//! (`src-tauri/src/api/`) proxies `base_url + path` requests and
//! keeps session cookies in a Rust-only jar that webview JavaScript
//! never sees. Accordingly this crate never reads cookies or
//! environment secrets: any auth header is supplied verbatim by the
//! caller via the `*_with_auth` builders, and the plain builders
//! return an empty (placeholder) header list.
//!
//! Endpoint evidence (grepped in-tree, see module constants):
//! - There is **no** `/api/models`, `/v1/models`, `/api/usage`, or
//!   `/chat/completions` call anywhere in `src/`,
//!   `src-tauri/src/`, or `packages/chat-ui/src/`. The live Redchats
//!   model list arrives embedded in the `/api/session` payload
//!   (`Session.models` / `modelCatalog`), and chat streams over
//!   `POST /api/conversations/{id}/messages` with named SSE events —
//!   the host gateway shape this crate's `base_url + path` builders
//!   mirror.
//! - [`MODELS_PATH`] (`/v1/models`) is therefore the documented
//!   OpenAI-compatible fallback for provider catalogs (matching the
//!   parser in [`catalog`]), not an evidenced Redchats gateway route;
//!   [`SESSION_PATH`] (`/api/session`) is the evidenced route.
//! - [`USAGE_PATH`] (`/api/usage`) is an **assumption**: no usage
//!   endpoint exists in-tree (the Plan & Usage settings UI is static
//!   mock content). The host must confirm this path against the
//!   website API before any live use.

pub mod catalog;
pub mod usage;

pub use catalog::parse_models;
pub use usage::{UsageSnapshot, parse_usage_snapshot};

/// Errors from backend-client parsing.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum BackendError {
    /// A catalog payload did not have the expected shape (detail
    /// carried from the model-provider parser).
    #[error("malformed catalog response: {detail}")]
    MalformedCatalog {
        /// Parser detail.
        detail: String,
    },
    /// A usage payload was not a JSON object or carried a field of
    /// the wrong type. (Missing fields are tolerated; see
    /// [`usage::parse_usage_snapshot`].)
    #[error("malformed usage response: {detail}")]
    MalformedUsage {
        /// Parser detail.
        detail: String,
    },
    /// Usage text was not valid JSON.
    #[error("invalid usage JSON: {detail}")]
    InvalidJson {
        /// The JSON parser's error message.
        detail: String,
    },
}

/// OpenAI-compatible model-list path (documented fallback; see the
/// crate docs for why this is not an evidenced gateway route).
pub const MODELS_PATH: &str = "/v1/models";

/// Evidenced Redchats gateway session path; the live model list
/// (`Session.models` / `modelCatalog`) rides in this payload.
pub const SESSION_PATH: &str = "/api/session";

/// Assumed usage path. UNVERIFIED — no in-tree caller exists; see
/// crate docs. Kept as a named constant so a corrected path is a
/// one-line change for the host.
pub const USAGE_PATH: &str = "/api/usage";

/// Pure request builder for the Redchats backend (and, by the same
/// `base_url + path` pattern, OpenAI-compatible provider bases).
///
/// Construct via [`BackendClient::new`] to get trailing-slash
/// normalization; the public field mirrors the spec shape
/// `BackendClient { base_url }`. No field is ever populated from
/// cookies or the environment by this crate.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BackendClient {
    /// Base URL with no trailing slash (as normalized by `new`).
    pub base_url: String,
}

impl BackendClient {
    /// A client for `base_url`, whitespace-trimmed and stripped of
    /// trailing `/` characters so `base_url + path` joins cleanly.
    /// No validation is performed (no URL parser in this wave); an
    /// empty base yields bare paths, which a host may resolve
    /// itself.
    pub fn new(base_url: impl Into<String>) -> Self {
        Self {
            base_url: base_url.into().trim().trim_end_matches('/').to_owned(),
        }
    }

    fn url(&self, path: &str) -> String {
        format!("{}{path}", self.base_url.trim_end_matches('/'))
    }

    fn auth_headers(authorization: &str) -> Vec<(String, String)> {
        if authorization.trim().is_empty() {
            Vec::new()
        } else {
            vec![("Authorization".to_owned(), authorization.to_owned())]
        }
    }

    /// GET request for the OpenAI-compatible model list at
    /// [`MODELS_PATH`]. Headers are an empty placeholder this wave:
    /// cookies/auth are the host transport's business (see crate
    /// docs); use [`BackendClient::models_request_with_auth`] to
    /// attach a caller-supplied `Authorization` value.
    #[must_use]
    pub fn models_request(&self) -> (String, Vec<(String, String)>) {
        (self.url(MODELS_PATH), Vec::new())
    }

    /// [`BackendClient::models_request`] with a verbatim
    /// caller-supplied `Authorization` header value (scheme
    /// included, e.g. `Bearer …`). An empty/blank value behaves
    /// like the plain builder. The value is never read from cookies
    /// or the environment here.
    #[must_use]
    pub fn models_request_with_auth(&self, authorization: &str) -> (String, Vec<(String, String)>) {
        (self.url(MODELS_PATH), Self::auth_headers(authorization))
    }

    /// GET request for the evidenced Redchats session payload at
    /// [`SESSION_PATH`], whose `models`/`modelCatalog` fields are
    /// the live model list in the current clients.
    #[must_use]
    pub fn session_request(&self) -> (String, Vec<(String, String)>) {
        (self.url(SESSION_PATH), Vec::new())
    }

    /// GET request for usage at [`USAGE_PATH`] (assumed path — see
    /// crate docs). Headers are an empty placeholder, as with
    /// [`BackendClient::models_request`].
    #[must_use]
    pub fn usage_request(&self) -> (String, Vec<(String, String)>) {
        (self.url(USAGE_PATH), Vec::new())
    }

    /// [`BackendClient::usage_request`] with a verbatim
    /// caller-supplied `Authorization` header value.
    #[must_use]
    pub fn usage_request_with_auth(&self, authorization: &str) -> (String, Vec<(String, String)>) {
        (self.url(USAGE_PATH), Self::auth_headers(authorization))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_normalizes_trailing_slashes_and_whitespace() {
        assert_eq!(
            BackendClient::new("https://redchat-api.onrender.com/").base_url,
            "https://redchat-api.onrender.com"
        );
        assert_eq!(
            BackendClient::new("  https://example.com/api//  ").base_url,
            "https://example.com/api"
        );
        // Struct-literal construction also works (spec shape); the
        // builders re-strip defensively.
        let client = BackendClient {
            base_url: "https://example.com/".into(),
        };
        assert_eq!(client.models_request().0, "https://example.com/v1/models");
    }

    #[test]
    fn models_request_uses_fallback_path_with_empty_headers() {
        let client = BackendClient::new("https://api.openai.com/v1");
        assert_eq!(
            client.models_request(),
            ("https://api.openai.com/v1/v1/models".into(), Vec::new())
        );
    }

    #[test]
    fn session_request_uses_evidenced_gateway_path() {
        let client = BackendClient::new("https://redchat-api.onrender.com");
        assert_eq!(
            client.session_request(),
            (
                "https://redchat-api.onrender.com/api/session".into(),
                Vec::new()
            )
        );
    }

    #[test]
    fn usage_request_uses_assumed_gateway_path_with_empty_headers() {
        let client = BackendClient::new("https://redchat-api.onrender.com/");
        assert_eq!(
            client.usage_request(),
            (
                "https://redchat-api.onrender.com/api/usage".into(),
                Vec::new()
            )
        );
    }

    #[test]
    fn with_auth_inserts_verbatim_caller_header_only() {
        let client = BackendClient::new("https://redchat-api.onrender.com");
        let (url, headers) = client.usage_request_with_auth("Bearer abc123");
        assert_eq!(url, "https://redchat-api.onrender.com/api/usage");
        assert_eq!(
            headers,
            vec![("Authorization".to_owned(), "Bearer abc123".to_owned())]
        );
        // Blank auth is the placeholder behavior, never a header
        // synthesized from anywhere else.
        assert_eq!(client.models_request_with_auth("  ").1, Vec::new());
        assert_eq!(client.models_request_with_auth("").1, Vec::new());
    }
}
