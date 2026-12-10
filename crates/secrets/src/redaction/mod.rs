//! Redaction of secrets from text destined for logs or display.
//!
//! [`Redactor`] masks, in order:
//!
//! 1. every registered secret (see [`Redactor::register_secret`]),
//! 2. `Bearer <token>` credentials,
//! 3. `sk-...` / `sk_live_...` / `sk_test_...` style API keys, and
//! 4. the values of `key=value`, `key: value` and `"key": "value"`
//!    assignments whose key contains `api_key`, `apikey`, `api-key`,
//!    `token`, `secret` or `password` (case-insensitive).
//!
//! Masked spans are replaced with [`MASK`] (`"***"`); surrounding syntax
//! (the `Bearer ` scheme, key names, quotes, delimiters) is preserved.
//!
//! The pattern matching is a hand-written scanner — no regex dependency.
//! It is deliberately conservative: sensitive-key detection is a substring
//! match, so e.g. a `secretary=` key is also masked. Prefer over-masking
//! in logs over leaking a credential.
//!
//! This module only *masks* text. It does not store, encrypt or transmit
//! secrets; keep real credentials in the platform keyring / environment.

/// Replacement text for every masked span.
pub const MASK: &str = "***";

/// Minimum length (in chars) for a secret to be registered.
///
/// Shorter strings are ignored: masking a 1–3 char substring would mangle
/// ordinary prose (nearly every word contains an `a` or `in`) without
/// protecting anything worth protecting.
pub const MIN_SECRET_CHARS: usize = 4;

/// Minimum number of key characters after an `sk-`-style prefix for the
/// span to be treated as an API key. Guards against masking short prose
/// fragments such as `sk-test`.
const MIN_SK_SUFFIX_CHARS: usize = 8;

/// Key substrings (lowercase) whose assigned value is masked.
const SENSITIVE_KEY_PARTS: [&str; 6] = [
    "api_key",
    "apikey",
    "api-key",
    "token",
    "secret",
    "password",
];

/// Secrets registered for masking, plus built-in credential patterns.
///
/// ```rust
/// use redchats_secrets::redaction::Redactor;
///
/// let mut redactor = Redactor::new();
/// redactor.register_secret("hunter2-secret");
/// assert_eq!(redactor.redact("pw is hunter2-secret, ok"), "pw is ***, ok");
/// ```
#[derive(Debug, Clone, Default)]
pub struct Redactor {
    secrets: Vec<String>,
}

impl Redactor {
    /// Create an empty redactor (built-in patterns still apply).
    pub fn new() -> Self {
        Self::default()
    }

    /// Register a secret string to mask wherever it appears.
    ///
    /// Empty strings and strings shorter than [`MIN_SECRET_CHARS`]
    /// characters (after trimming surrounding whitespace) are ignored —
    /// see that constant for the rationale. Registering the same secret
    /// twice has no additional effect.
    pub fn register_secret(&mut self, secret: impl Into<String>) {
        let secret = secret.into();
        let trimmed = secret.trim();
        if trimmed.chars().count() < MIN_SECRET_CHARS {
            return;
        }
        if !self.secrets.iter().any(|s| s == trimmed) {
            self.secrets.push(trimmed.to_owned());
        }
    }

    /// Number of registered secrets currently held.
    pub fn secret_count(&self) -> usize {
        self.secrets.len()
    }

    /// Return `text` with registered secrets and built-in credential
    /// patterns replaced by [`MASK`].
    pub fn redact(&self, text: &str) -> String {
        let mut out = text.to_owned();
        // Longest first so a secret that is a substring of another does
        // not partially consume the longer one's occurrences.
        let mut secrets: Vec<&String> = self.secrets.iter().collect();
        secrets.sort_by_key(|s| std::cmp::Reverse(s.len()));
        for secret in secrets {
            if out.contains(secret.as_str()) {
                out = out.replace(secret.as_str(), MASK);
            }
        }
        mask_patterns(&out)
    }
}

/// Redact `text` using `secrets` as the registered-secret list.
///
/// Equivalent to building a [`Redactor`], registering each secret
/// (see [`Redactor::register_secret`] for the length rule) and calling
/// [`Redactor::redact`]. Built-in patterns always apply.
pub fn redact(text: &str, secrets: &[String]) -> String {
    let mut redactor = Redactor::new();
    for secret in secrets {
        redactor.register_secret(secret.clone());
    }
    redactor.redact(text)
}

fn slice_str(chars: &[char], range: std::ops::Range<usize>) -> String {
    chars[range].iter().collect()
}

/// True if `word` (lowercase ASCII) matches `chars` at `start`,
/// case-insensitively.
fn matches_ci_at(chars: &[char], start: usize, word: &str) -> bool {
    if start + word.len() > chars.len() {
        return false;
    }
    chars[start..start + word.len()]
        .iter()
        .zip(word.chars())
        .all(|(a, b)| a.to_ascii_lowercase() == b)
}

/// Word-boundary check: position `i` does not continue a larger token.
fn at_boundary(chars: &[char], i: usize) -> bool {
    i == 0
        || !(chars[i - 1].is_alphanumeric()
            || matches!(chars[i - 1], '_' | '-' | '.'))
}

/// Scan `text` once, masking built-in credential patterns.
fn mask_patterns(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < chars.len() {
        if let Some((rendered, next)) = match_bearer(&chars, i) {
            out.push_str(&rendered);
            i = next;
        } else if let Some(next) = match_sk_key(&chars, i) {
            out.push_str(MASK);
            i = next;
        } else if let Some((rendered, next)) = match_sensitive_assignment(&chars, i) {
            out.push_str(&rendered);
            i = next;
        } else {
            out.push(chars[i]);
            i += 1;
        }
    }
    out
}

/// `Bearer <token>` at `i`: keep scheme and spacing, mask the token.
fn match_bearer(chars: &[char], i: usize) -> Option<(String, usize)> {
    if !at_boundary(chars, i) || !matches_ci_at(chars, i, "bearer") {
        return None;
    }
    let mut j = i + "bearer".len();
    if j >= chars.len() || !chars[j].is_whitespace() {
        return None;
    }
    while j < chars.len() && chars[j].is_whitespace() {
        j += 1;
    }
    let token_start = j;
    while j < chars.len()
        && !chars[j].is_whitespace()
        && !matches!(
            chars[j],
            '"' | '\'' | ',' | ';' | '<' | '>' | '[' | ']' | '{' | '}' | '(' | ')'
        )
    {
        j += 1;
    }
    if j == token_start {
        return None;
    }
    let mut rendered = slice_str(chars, i..token_start);
    rendered.push_str(MASK);
    Some((rendered, j))
}

/// `sk-...`, `sk_live_...` or `sk_test_...` API key at `i`.
fn match_sk_key(chars: &[char], i: usize) -> Option<usize> {
    if !at_boundary(chars, i) {
        return None;
    }
    for prefix in ["sk_live_", "sk_test_", "sk-"] {
        if !matches_ci_at(chars, i, prefix) {
            continue;
        }
        let mut j = i + prefix.len();
        let suffix_start = j;
        while j < chars.len()
            && (chars[j].is_alphanumeric() || matches!(chars[j], '_' | '-'))
        {
            j += 1;
        }
        if j - suffix_start >= MIN_SK_SUFFIX_CHARS {
            return Some(j);
        }
        return None;
    }
    None
}

fn is_sensitive_key(key_lower: &str) -> bool {
    SENSITIVE_KEY_PARTS
        .iter()
        .any(|part| key_lower.contains(part))
}

/// Sensitive `key=value`, `key: value` or `"key": "value"` at `i`:
/// keep the key, separator and quotes, mask only the value.
fn match_sensitive_assignment(chars: &[char], i: usize) -> Option<(String, usize)> {
    if !at_boundary(chars, i) {
        return None;
    }
    let mut j = i;
    let quote = if chars[j] == '"' || chars[j] == '\'' {
        let q = chars[j];
        j += 1;
        Some(q)
    } else {
        None
    };
    let key_start = j;
    while j < chars.len()
        && (chars[j].is_alphanumeric() || matches!(chars[j], '_' | '-' | '.'))
    {
        j += 1;
    }
    if j == key_start {
        return None;
    }
    let key: String = chars[key_start..j].iter().collect();
    if !is_sensitive_key(&key.to_lowercase()) {
        return None;
    }
    if let Some(q) = quote {
        if j >= chars.len() || chars[j] != q {
            return None;
        }
        j += 1;
    }
    while j < chars.len() && matches!(chars[j], ' ' | '\t') {
        j += 1;
    }
    if j >= chars.len() || !matches!(chars[j], '=' | ':') {
        return None;
    }
    j += 1;
    while j < chars.len() && matches!(chars[j], ' ' | '\t') {
        j += 1;
    }
    if j >= chars.len() {
        return None;
    }

    if chars[j] == '"' || chars[j] == '\'' {
        let q = chars[j];
        let value_start = j + 1;
        let mut k = value_start;
        while k < chars.len() && chars[k] != q && chars[k] != '\n' {
            k += 1;
        }
        if k == value_start {
            return None; // empty value: nothing to mask
        }
        let mut rendered = slice_str(chars, i..value_start);
        rendered.push_str(MASK);
        if k < chars.len() && chars[k] == q {
            rendered.push(q);
            Some((rendered, k + 1))
        } else {
            // Unterminated quote: masked through end of line.
            Some((rendered, k))
        }
    } else {
        let value_start = j;
        let mut k = j;
        while k < chars.len()
            && !chars[k].is_whitespace()
            && !matches!(chars[k], ',' | ';' | '}' | ']' | '"' | '\'' | '<' | '>')
        {
            k += 1;
        }
        if k == value_start {
            return None;
        }
        let mut rendered = slice_str(chars, i..value_start);
        rendered.push_str(MASK);
        Some((rendered, k))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registered_secret_is_masked_everywhere() {
        let mut redactor = Redactor::new();
        redactor.register_secret("hunter2-secret");
        assert_eq!(
            redactor.redact("pw=hunter2-secret and again hunter2-secret!"),
            "pw=*** and again ***!"
        );
    }

    #[test]
    fn bearer_token_is_masked() {
        let redactor = Redactor::new();
        assert_eq!(
            redactor.redact("Authorization: Bearer abcdef123456 tail"),
            "Authorization: Bearer *** tail"
        );
        assert_eq!(
            redactor.redact("bearer eyJhbGciOiJIUzI1NiJ9.payload.sig"),
            "bearer ***"
        );
    }

    #[test]
    fn jsonish_sensitive_values_are_masked() {
        let redactor = Redactor::new();
        assert_eq!(
            redactor.redact(r#"{"token": "tok-abcdef123456", "name": "x"}"#),
            r#"{"token": "***", "name": "x"}"#
        );
        assert_eq!(
            redactor.redact(r#""api_key": "abcd1234efgh""#),
            r#""api_key": "***""#
        );
    }

    #[test]
    fn key_value_assignments_are_masked() {
        let redactor = Redactor::new();
        assert_eq!(
            redactor.redact("API_TOKEN=abc123xyz other=keep"),
            "API_TOKEN=*** other=keep"
        );
        assert_eq!(
            redactor.redact(r#"password="hunter2!""#),
            r#"password="***""#
        );
    }

    #[test]
    fn sk_style_keys_are_masked() {
        let redactor = Redactor::new();
        assert_eq!(
            redactor.redact("key sk-1234567890abcdef done"),
            "key *** done"
        );
        assert_eq!(
            redactor.redact("sk_live_51H7exampleKEY99"),
            "***"
        );
    }

    #[test]
    fn short_and_empty_secrets_are_ignored() {
        let mut redactor = Redactor::new();
        redactor.register_secret("");
        redactor.register_secret("abc");
        redactor.register_secret("ab");
        assert_eq!(redactor.secret_count(), 0);
        assert_eq!(redactor.redact("abc ab"), "abc ab");
    }

    #[test]
    fn non_secret_text_is_unchanged() {
        let redactor = Redactor::new();
        let text = "the model is ready, just a normal sentence.";
        assert_eq!(redactor.redact(text), text);
        assert_eq!(redactor.redact(""), "");
    }

    #[test]
    fn free_fn_redacts_with_supplied_secrets() {
        let secrets = vec!["s3cr3t-value".to_string(), "ab".to_string()];
        assert_eq!(
            redact("value is s3cr3t-value, ab stays", &secrets),
            "value is ***, ab stays"
        );
    }
}
