//! OAuth2 token-set parsing and expiry.
//!
//! A [`TokenSet`] carries credentials: never log it, its
//! `access_token`/`refresh_token`, or the value of
//! [`TokenSet::auth_header`].

use serde::{Deserialize, Serialize};

/// Errors from token parsing.
#[derive(Debug, thiserror::Error)]
pub enum TokenError {
    /// The JSON could not be read as a token set. The message comes
    /// from the JSON parser (positions, not token contents).
    #[error("invalid token JSON: {0}")]
    Parse(#[from] serde_json::Error),
}

/// Default `token_type` when a provider omits it.
fn default_token_type() -> String {
    "Bearer".to_string()
}

/// An OAuth2 token response.
///
/// Field names match the provider's JSON (`access_token`, …). Parsing
/// is tolerant: `refresh_token` and `expires_in` are optional and a
/// missing `token_type` defaults to `"Bearer"`.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TokenSet {
    /// Access token presented to APIs.
    pub access_token: String,
    /// Refresh token, when the provider issued one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub refresh_token: Option<String>,
    /// Access-token lifetime in seconds, when the provider sent one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expires_in: Option<u64>,
    /// Token-type scheme, normally `"Bearer"`.
    #[serde(default = "default_token_type")]
    pub token_type: String,
}

impl std::fmt::Debug for TokenSet {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        // Redact credentials so a stray `{:?}` in a log cannot leak them.
        f.debug_struct("TokenSet")
            .field("access_token", &"<redacted>")
            .field(
                "refresh_token",
                &self.refresh_token.as_ref().map(|_| "<redacted>"),
            )
            .field("expires_in", &self.expires_in)
            .field("token_type", &self.token_type)
            .finish()
    }
}

impl TokenSet {
    /// Parse a token set from a provider JSON response string.
    ///
    /// # Errors
    ///
    /// Returns [`TokenError::Parse`] when `json` is not a token set
    /// (missing `access_token`, malformed JSON, wrong field types).
    pub fn parse(json: &str) -> Result<Self, TokenError> {
        Ok(serde_json::from_str(json)?)
    }

    /// Alias for [`TokenSet::parse`].
    ///
    /// # Errors
    ///
    /// Same as [`TokenSet::parse`].
    pub fn from_json(json: &str) -> Result<Self, TokenError> {
        Self::parse(json)
    }

    /// Authorization header value, e.g. `Bearer …`.
    ///
    /// This is a credential: never log the returned string.
    pub fn auth_header(&self) -> String {
        let scheme = if self.token_type.trim().is_empty() {
            "Bearer"
        } else {
            self.token_type.as_str()
        };
        format!("{scheme} {}", self.access_token)
    }

    /// Whether this token is expired at `now_unix`, given it was issued
    /// at `issued_unix`. A token with no `expires_in` is treated as
    /// never expiring here; callers should still handle API `401`s.
    pub fn is_expired(&self, now_unix: i64, issued_unix: i64) -> bool {
        match self.expires_in {
            None => false,
            Some(expires_in) => is_expired(now_unix, expires_in, issued_unix),
        }
    }
}

/// Whether a token issued at `issued_unix` with a lifetime of
/// `expires_in` seconds is expired at `now_unix`
/// (`now_unix >= issued_unix + expires_in`).
pub fn is_expired(now_unix: i64, expires_in: u64, issued_unix: i64) -> bool {
    // i128 headroom so issued+expires cannot overflow near either end.
    let expiry = i128::from(issued_unix) + i128::from(expires_in);
    i128::from(now_unix) >= expiry
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_full_token_json() {
        let set = TokenSet::parse(
            r#"{"access_token":"ya29.example","refresh_token":"1//refresh","expires_in":3600,"token_type":"Bearer"}"#,
        )
        .expect("parse");
        assert_eq!(set.access_token, "ya29.example");
        assert_eq!(set.refresh_token.as_deref(), Some("1//refresh"));
        assert_eq!(set.expires_in, Some(3600));
        assert_eq!(set.token_type, "Bearer");
        assert_eq!(set.auth_header(), "Bearer ya29.example");
    }

    #[test]
    fn parse_is_tolerant_of_missing_optionals() {
        let set = TokenSet::parse(r#"{"access_token":"abc"}"#).expect("parse");
        assert_eq!(set.refresh_token, None);
        assert_eq!(set.expires_in, None);
        assert_eq!(set.token_type, "Bearer");
        assert_eq!(set.auth_header(), "Bearer abc");
        // Unknown extra fields are ignored, not an error.
        let set = TokenSet::from_json(r#"{"access_token":"abc","scope":"openid","id_token":"x"}"#)
            .expect("parse");
        assert_eq!(set.access_token, "abc");
    }

    #[test]
    fn parse_rejects_garbage() {
        assert!(matches!(
            TokenSet::parse("not json"),
            Err(TokenError::Parse(_))
        ));
        assert!(matches!(
            TokenSet::parse(r#"{"token_type":"Bearer"}"#),
            Err(TokenError::Parse(_))
        ));
    }

    #[test]
    fn expiry_boundary() {
        // Issued at 1000 with a 3600s lifetime expires at 4600.
        assert!(!is_expired(4599, 3600, 1000));
        assert!(is_expired(4600, 3600, 1000));
        assert!(is_expired(9999, 3600, 1000));
        assert!(!is_expired(1000, 3600, 1000));

        let set = TokenSet {
            access_token: "tok".to_string(),
            refresh_token: None,
            expires_in: Some(3600),
            token_type: "Bearer".to_string(),
        };
        assert!(!set.is_expired(4599, 1000));
        assert!(set.is_expired(4600, 1000));

        let no_expiry = TokenSet {
            access_token: "tok".to_string(),
            refresh_token: None,
            expires_in: None,
            token_type: "Bearer".to_string(),
        };
        assert!(!no_expiry.is_expired(i64::MAX, 1000));
    }

    #[test]
    fn empty_token_type_falls_back_to_bearer() {
        let set = TokenSet {
            access_token: "tok".to_string(),
            refresh_token: None,
            expires_in: None,
            token_type: String::new(),
        };
        assert_eq!(set.auth_header(), "Bearer tok");
    }
}
