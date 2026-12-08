//! OAuth2 Authorization Code + PKCE pure helpers.
//!
//! No browser and no network happen here: callers open
//! [`google_auth_url`] themselves, generate a verifier with
//! [`generate_verifier`], and send [`challenge_s256`] to the provider.

use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use sha2::{Digest, Sha256};

/// Errors from the PKCE helpers in this module.
#[derive(Debug, thiserror::Error)]
pub enum FlowError {
    /// Entropy supplied for a code verifier was shorter than 32 bytes.
    #[error("entropy too short for a code verifier: {len} bytes (need at least 32)")]
    EntropyTooShort {
        /// Length of the supplied entropy slice.
        len: usize,
    },
}

/// OAuth scopes requested by [`google_auth_url`].
pub const GOOGLE_SCOPES: [&str; 3] = ["openid", "email", "profile"];

/// Google's OAuth2 authorization endpoint.
const GOOGLE_AUTH_ENDPOINT: &str = "https://accounts.google.com/o/oauth2/v2/auth";

/// Minimum entropy accepted by [`generate_verifier`]. 32 bytes encode to
/// the 43 characters of a minimum-length PKCE verifier.
const MIN_ENTROPY_LEN: usize = 32;

/// Percent-encode a query value, keeping only the unreserved set
/// `A-Za-z0-9-_.~` and encoding every other UTF-8 byte as uppercase
/// `%XX`. A space becomes `%20` (never `+`).
pub fn percent_encode(value: &str) -> String {
    const HEX: &[u8; 16] = b"0123456789ABCDEF";
    let mut out = String::with_capacity(value.len());
    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char);
            }
            _ => {
                out.push('%');
                out.push(HEX[(byte >> 4) as usize] as char);
                out.push(HEX[(byte & 0x0F) as usize] as char);
            }
        }
    }
    out
}

/// Alias for [`percent_encode`].
pub fn url_encode(value: &str) -> String {
    percent_encode(value)
}

/// Build the Google authorization URL for an Authorization Code + PKCE
/// flow. All query values are percent-encoded; scopes are joined with a
/// single space, which encodes to `%20`.
pub fn google_auth_url(
    client_id: &str,
    redirect_uri: &str,
    state: &str,
    code_challenge: &str,
) -> String {
    let scope = percent_encode(&GOOGLE_SCOPES.join(" "));
    format!(
        "{GOOGLE_AUTH_ENDPOINT}?client_id={}&redirect_uri={}&response_type=code&scope={scope}&state={}&code_challenge={}&code_challenge_method=S256",
        percent_encode(client_id),
        percent_encode(redirect_uri),
        percent_encode(state),
        percent_encode(code_challenge),
    )
}

/// Build a PKCE `code_verifier` by base64url-no-pad encoding `entropy`.
///
/// # Errors
///
/// Returns [`FlowError::EntropyTooShort`] when fewer than 32 bytes are
/// supplied. Callers must pass real randomness; this helper only checks
/// length and encodes.
pub fn generate_verifier(entropy: &[u8]) -> Result<String, FlowError> {
    if entropy.len() < MIN_ENTROPY_LEN {
        return Err(FlowError::EntropyTooShort { len: entropy.len() });
    }
    Ok(URL_SAFE_NO_PAD.encode(entropy))
}

/// Compute the PKCE `S256` code challenge for a verifier:
/// base64url-no-pad of `SHA256(verifier)`.
pub fn challenge_s256(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

/// Compare an expected OAuth `state` with the returned one.
///
/// Hand loop that folds length and byte differences into one
/// accumulator instead of short-circuiting on the first mismatch, so
/// the comparison does not reveal the position of the first difference.
pub fn validate_state(expected: &str, actual: &str) -> bool {
    let mut diff = expected.len() ^ actual.len();
    let max = expected.len().max(actual.len());
    for i in 0..max {
        let e = expected.as_bytes().get(i).copied().unwrap_or(0);
        let a = actual.as_bytes().get(i).copied().unwrap_or(0);
        diff |= usize::from(e ^ a);
    }
    diff == 0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn percent_encoding_exact() {
        // Unreserved set passes through untouched.
        assert_eq!(percent_encode("AZaz09-_.~"), "AZaz09-_.~");
        // Space is %20, reserved characters are uppercase %XX.
        assert_eq!(percent_encode("a b:c/d?e=f&g"), "a%20b%3Ac%2Fd%3Fe%3Df%26g");
        assert_eq!(percent_encode("+"), "%2B");
        // Multi-byte UTF-8 is encoded byte by byte.
        assert_eq!(percent_encode("é"), "%C3%A9");
        assert_eq!(url_encode("a b"), "a%20b");
    }

    #[test]
    fn google_auth_url_contains_params() {
        let url = google_auth_url(
            "client-123",
            "http://127.0.0.1:8080/callback",
            "st ate",
            "challenge-xyz",
        );
        assert!(
            url.starts_with("https://accounts.google.com/o/oauth2/v2/auth?"),
            "{url}"
        );
        assert!(url.contains("client_id=client-123"), "{url}");
        assert!(
            url.contains("redirect_uri=http%3A%2F%2F127.0.0.1%3A8080%2Fcallback"),
            "{url}"
        );
        assert!(url.contains("response_type=code"), "{url}");
        // Scopes joined by a space, encoded as %20.
        assert!(url.contains("scope=openid%20email%20profile"), "{url}");
        assert!(url.contains("state=st%20ate"), "{url}");
        assert!(url.contains("code_challenge=challenge-xyz"), "{url}");
        assert!(url.contains("code_challenge_method=S256"), "{url}");
    }

    #[test]
    fn pkce_rfc7636_appendix_b_vector() {
        let verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
        assert_eq!(
            challenge_s256(verifier),
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        );
    }

    #[test]
    fn generate_verifier_requires_32_bytes() {
        assert!(matches!(
            generate_verifier(&[0u8; 31]),
            Err(FlowError::EntropyTooShort { len: 31 })
        ));
        let verifier = generate_verifier(&[0u8; 32]).expect("32 bytes is enough");
        // 32 zero bytes base64url-encode to 43 'A' characters, no padding.
        assert_eq!(verifier, "A".repeat(43));
        assert!(!verifier.contains('='));
    }

    #[test]
    fn validate_state_compares() {
        assert!(validate_state("s3cret-state", "s3cret-state"));
        assert!(!validate_state("s3cret-state", "s3cret-statf"));
        assert!(!validate_state("short", "shorter"));
        assert!(!validate_state("", "x"));
        assert!(validate_state("", ""));
    }
}
