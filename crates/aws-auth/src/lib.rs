//! AWS Signature Version 4 signing, pure and offline: no network
//! I/O and no live AWS call here or in tests. [`sign_request`]
//! returns the `Authorization` header plus `x-amz-date` (and
//! `x-amz-security-token` when a session token is set). Host comes
//! from the URL authority; `x-amz-date` uses a hand-rolled
//! civil-from-days conversion; other caller headers are signed
//! (lowercased, trimmed/collapsed, sorted) except the
//! generated/owned `host`/`authorization`/`x-amz-date`/
//! `x-amz-security-token`/`x-amz-content-sha256`. Payload hash is
//! the hex SHA-256 of the body.
//!
//! Limitations: no `x-amz-content-sha256` header is emitted/signed
//! (S3-style services requiring it must add it outside); canonical
//! URI/query are taken as written (assumed percent-encoded) beyond
//! sorting query pairs; duplicate caller headers resolve last-wins.

use std::collections::BTreeMap;

use sha2::{Digest, Sha256};

/// Static AWS credentials; `secret` is signing-key material only.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AwsCreds {
    /// Access key id, e.g. `AKIDEXAMPLE`.
    pub access_key: String,
    /// Secret access key used to derive the signing key.
    pub secret: String,
    /// Optional session token; returned and signed when set.
    pub session_token: Option<String>,
}

impl AwsCreds {
    /// Credentials with no session token.
    pub fn new(access_key: impl Into<String>, secret: impl Into<String>) -> Self {
        Self {
            access_key: access_key.into(),
            secret: secret.into(),
            session_token: None,
        }
    }

    /// Builder-style: attach a session token.
    #[must_use]
    pub fn with_session_token(mut self, token: impl Into<String>) -> Self {
        self.session_token = Some(token.into());
        self
    }
}

/// Sign a request, returning `x-amz-date`, optionally
/// `x-amz-security-token`, and `Authorization` to add. `now_unix`
/// (epoch seconds) is the sole, injectable source of "now".
#[allow(clippy::too_many_arguments)]
pub fn sign_request(
    method: &str,
    url: &str,
    headers: &[(String, String)],
    body: &[u8],
    creds: &AwsCreds,
    service: &str,
    region: &str,
    now_unix: u64,
) -> Vec<(String, String)> {
    let parts = split_url(url);
    let amz_date = format_amz_date(now_unix);
    let datestamp = &amz_date[..8];

    // Canonical headers: caller headers (minus generated/owned
    // names), then host, x-amz-date, and the session token.
    let mut canonical: BTreeMap<String, String> = BTreeMap::new();
    for (name, value) in headers {
        let name = name.trim().to_ascii_lowercase();
        if name.is_empty() || is_owned_header(&name) {
            continue;
        }
        canonical.insert(name, normalize_header_value(value));
    }
    if !parts.host.is_empty() {
        canonical.insert("host".to_owned(), parts.host.clone());
    }
    canonical.insert("x-amz-date".to_owned(), amz_date.clone());
    if let Some(token) = creds.session_token.as_deref().filter(|t| !t.is_empty()) {
        canonical.insert("x-amz-security-token".to_owned(), token.to_owned());
    }
    let signed_headers = canonical.keys().cloned().collect::<Vec<_>>().join(";");
    let canonical_headers: String = canonical
        .iter()
        .map(|(name, value)| format!("{name}:{value}\n"))
        .collect();

    let payload_hash = sha256_hex(body);
    // `canonical_headers` already ends each header line (including
    // the last) with '\n', so the signed-headers line follows it
    // directly — no extra blank line separator there.
    let canonical_request = format!(
        "{}\n{}\n{}\n{}{signed_headers}\n{payload_hash}",
        method.trim().to_ascii_uppercase(),
        parts.uri,
        canonical_query(&parts.query),
        canonical_headers,
    );
    let scope = format!("{datestamp}/{region}/{service}/aws4_request");
    let string_to_sign = format!(
        "AWS4-HMAC-SHA256\n{amz_date}\n{scope}\n{}",
        sha256_hex(canonical_request.as_bytes())
    );
    let signing_key = derive_signing_key(&creds.secret, datestamp, region, service);
    let signature = hex_encode(&hmac_sha256(&signing_key, string_to_sign.as_bytes()));
    let authorization = format!(
        "AWS4-HMAC-SHA256 Credential={}/{scope}, SignedHeaders={signed_headers}, \
         Signature={signature}",
        creds.access_key
    );

    let mut out = vec![("x-amz-date".to_owned(), amz_date)];
    if let Some(token) = creds.session_token.as_deref().filter(|t| !t.is_empty()) {
        out.push(("x-amz-security-token".to_owned(), token.to_owned()));
    }
    out.push(("Authorization".to_owned(), authorization));
    out
}

/// Headers this signer generates or owns; caller-supplied values
/// for these are ignored to avoid duplicate/conflicting signing.
fn is_owned_header(lower_name: &str) -> bool {
    matches!(
        lower_name,
        "host" | "authorization" | "x-amz-date" | "x-amz-security-token" | "x-amz-content-sha256"
    )
}

/// Trim and collapse runs of whitespace to single spaces.
fn normalize_header_value(value: &str) -> String {
    value.split_whitespace().collect::<Vec<_>>().join(" ")
}

struct UrlParts {
    host: String,
    uri: String,
    query: String,
}

/// Split a URL into the pieces SigV4 needs, without a URL parser:
/// authority (minus userinfo, lowercased, port kept) as the `host`
/// header value, the raw path (`/` when empty), and the raw query.
fn split_url(url: &str) -> UrlParts {
    let trimmed = url.trim();
    let after_scheme = match trimmed.find("://") {
        Some(idx) => &trimmed[idx + 3..],
        None => trimmed.strip_prefix("//").unwrap_or(trimmed),
    };
    let no_fragment = after_scheme.split('#').next().unwrap_or(after_scheme);
    let (before_query, query) = match no_fragment.split_once('?') {
        Some((before, query)) => (before, query),
        None => (no_fragment, ""),
    };
    let (authority, uri) = match before_query.find('/') {
        Some(idx) => (&before_query[..idx], &before_query[idx..]),
        None => (before_query, ""),
    };
    let host_port = match authority.rfind('@') {
        Some(idx) => &authority[idx + 1..],
        None => authority,
    };
    UrlParts {
        host: host_port.to_ascii_lowercase(),
        uri: if uri.is_empty() {
            "/".to_owned()
        } else {
            uri.to_owned()
        },
        query: query.to_owned(),
    }
}

/// Canonical query string: `key=value` pairs sorted by key then
/// value, otherwise as written (assumed percent-encoded). A part
/// without `=` canonicalizes with an empty value.
fn canonical_query(query: &str) -> String {
    if query.is_empty() {
        return String::new();
    }
    let mut pairs: Vec<(String, String)> = query
        .split('&')
        .filter(|part| !part.is_empty())
        .map(|part| match part.split_once('=') {
            Some((key, value)) => (key.to_owned(), value.to_owned()),
            None => (part.to_owned(), String::new()),
        })
        .collect();
    pairs.sort();
    pairs
        .iter()
        .map(|(key, value)| format!("{key}={value}"))
        .collect::<Vec<_>>()
        .join("&")
}

/// `YYYYMMDDTHHMMSSZ` from Unix seconds, via the civil-from-days
/// algorithm (Howard Hinnant's calendar calculation), avoiding any
/// date/time dependency.
fn format_amz_date(now_unix: u64) -> String {
    let days = (now_unix / 86_400) as i64;
    let secs = now_unix % 86_400;
    let (year, month, day) = civil_from_days(days);
    format!(
        "{year:04}{month:02}{day:02}T{:02}{:02}{:02}Z",
        secs / 3600,
        (secs % 3600) / 60,
        secs % 60
    )
}

/// Days since 1970-01-01 -> `(year, month, day)` proleptic Gregorian.
fn civil_from_days(days_since_epoch: i64) -> (i64, u32, u32) {
    let z = days_since_epoch + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097; // day of era, [0, 146096]
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365; // [0, 399]
    let mut year = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100); // [0, 365]
    let mp = (5 * doy + 2) / 153; // month index from March, [0, 11]
    let day = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let month = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    if month <= 2 {
        year += 1;
    }
    (year, month, day)
}

/// SigV4 key chain: `HMAC("AWS4"+secret, datestamp)` -> region ->
/// service -> `"aws4_request"`.
fn derive_signing_key(secret: &str, datestamp: &str, region: &str, service: &str) -> [u8; 32] {
    let k_date = hmac_sha256(format!("AWS4{secret}").as_bytes(), datestamp.as_bytes());
    let k_region = hmac_sha256(&k_date, region.as_bytes());
    let k_service = hmac_sha256(&k_region, service.as_bytes());
    hmac_sha256(&k_service, b"aws4_request")
}

/// HMAC-SHA256 hand-built on `sha2` (the `hmac` crate is not in
/// the workspace lockfile): keys longer than the 64-byte block
/// are hashed first; shorter keys are zero-padded.
fn hmac_sha256(key: &[u8], message: &[u8]) -> [u8; 32] {
    const BLOCK_LEN: usize = 64;
    let mut key_block = [0u8; BLOCK_LEN];
    if key.len() > BLOCK_LEN {
        let hashed = Sha256::digest(key);
        key_block[..hashed.len()].copy_from_slice(&hashed);
    } else {
        key_block[..key.len()].copy_from_slice(key);
    }
    let mut inner: Vec<u8> = key_block.iter().map(|b| b ^ 0x36).collect();
    inner.extend_from_slice(message);
    let inner_hash = Sha256::digest(&inner);
    let mut outer: Vec<u8> = key_block.iter().map(|b| b ^ 0x5c).collect();
    outer.extend_from_slice(&inner_hash);
    Sha256::digest(&outer).into()
}

fn sha256_hex(data: &[u8]) -> String {
    hex_encode(&Sha256::digest(data))
}

fn hex_encode(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 0x0f) as usize] as char);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const CLASSIC_NOW: u64 = 1_440_938_160; // 20150830T123600Z

    fn classic_creds() -> AwsCreds {
        AwsCreds::new("AKIDEXAMPLE", "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY")
    }

    fn header<'a>(headers: &'a [(String, String)], name: &str) -> Option<&'a str> {
        headers
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.as_str())
    }

    fn sign(
        url: &str,
        headers: &[(String, String)],
        body: &[u8],
        creds: &AwsCreds,
    ) -> Vec<(String, String)> {
        sign_request(
            "GET",
            url,
            headers,
            body,
            creds,
            "iam",
            "us-east-1",
            CLASSIC_NOW,
        )
    }

    fn classic(headers: &[(String, String)], body: &[u8]) -> Vec<(String, String)> {
        sign(
            "https://iam.amazonaws.com/?Action=ListUsers&Version=2010-05-08",
            headers,
            body,
            &classic_creds(),
        )
    }

    fn sig_of(headers: &[(String, String)]) -> String {
        header(headers, "Authorization")
            .unwrap()
            .rsplit("Signature=")
            .next()
            .unwrap()
            .to_owned()
    }

    #[test]
    fn classic_vector_structure() {
        let signed = classic(&[], b"");
        assert_eq!(header(&signed, "x-amz-date"), Some("20150830T123600Z"));
        assert_eq!(header(&signed, "x-amz-security-token"), None);
        let auth = header(&signed, "Authorization").expect("authorization header");
        assert!(
            auth.contains("Credential=AKIDEXAMPLE/20150830/us-east-1/iam/aws4_request"),
            "{auth}"
        );
        assert!(auth.contains("SignedHeaders=host;x-amz-date"), "{auth}");
        let signature = auth.rsplit("Signature=").next().expect("signature part");
        assert_eq!(signature.len(), 64, "{auth}");
        assert!(
            signature
                .chars()
                .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()),
            "{signature}"
        );
    }

    #[test]
    fn signature_matches_independent_recomputation() {
        // Regression pin: expected value recomputed independently
        // (Python hashlib/hmac over a literally spelled-out
        // canonical request), not recalled from memory. Guards
        // canonical layout (no blank line after headers) + keys.
        let signature = sig_of(&classic(&[], b""));
        assert_eq!(
            signature,
            "934011901bb02730389623a442255015b65dfabfd4cda2f16398d329c1cea52c"
        );
    }

    #[test]
    fn signing_is_deterministic() {
        assert_eq!(classic(&[], b""), classic(&[], b""));
    }

    #[test]
    fn different_body_changes_signature() {
        assert_ne!(
            sig_of(&classic(&[], b"")),
            sig_of(&classic(&[], b"different body"))
        );
    }

    #[test]
    fn session_token_is_returned_and_signed() {
        let creds = classic_creds().with_session_token("tok123");
        let signed = sign("https://iam.amazonaws.com/", &[], b"", &creds);
        assert_eq!(header(&signed, "x-amz-security-token"), Some("tok123"));
        let auth = header(&signed, "Authorization").unwrap();
        assert!(
            auth.contains("SignedHeaders=host;x-amz-date;x-amz-security-token"),
            "{auth}"
        );
    }

    #[test]
    fn caller_headers_are_signed_sorted_and_owned_names_ignored() {
        let headers = vec![
            ("X-Custom".to_owned(), "  a   b ".to_owned()),
            (
                "Content-Type".to_owned(),
                "application/x-www-form-urlencoded".to_owned(),
            ),
            ("Authorization".to_owned(), "caller-forgery".to_owned()),
        ];
        let signed = classic(&headers, b"");
        let auth = header(&signed, "Authorization").unwrap();
        assert!(
            auth.contains("SignedHeaders=content-type;host;x-amz-date;x-custom"),
            "{auth}"
        );
        assert!(!auth.contains("caller-forgery"));
    }

    #[test]
    fn query_pair_order_does_not_change_signature() {
        let creds = classic_creds();
        let a = sign("https://iam.amazonaws.com/?b=2&a=1", &[], b"", &creds);
        let b = sign("https://iam.amazonaws.com/?a=1&b=2", &[], b"", &creds);
        assert_eq!(a, b);
    }

    #[test]
    fn amz_date_conversion_known_values() {
        assert_eq!(format_amz_date(0), "19700101T000000Z");
        assert_eq!(format_amz_date(CLASSIC_NOW), "20150830T123600Z");
        assert_eq!(format_amz_date(946_684_800), "20000101T000000Z");
        assert_eq!(format_amz_date(1_709_251_198), "20240229T235958Z"); // leap day
        assert_eq!(format_amz_date(1_704_164_645), "20240102T030405Z");
    }

    #[test]
    fn hmac_sha256_known_vectors() {
        // RFC 4231 case 1 + fox vector
        assert_eq!(
            hex_encode(&hmac_sha256(&[0x0bu8; 20], b"Hi There")),
            "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7"
        );
        assert_eq!(
            hex_encode(&hmac_sha256(
                b"key",
                b"The quick brown fox jumps over the lazy dog"
            )),
            "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8"
        );
        // Over-block keys are hashed first: HMAC(long, m) == HMAC(SHA256(long), m).
        let long_key = [0xaa_u8; 131];
        let hashed_key = Sha256::digest(long_key);
        assert_eq!(
            hmac_sha256(&long_key, b"Test Using Larger Than Block-Size Key"),
            hmac_sha256(&hashed_key, b"Test Using Larger Than Block-Size Key")
        );
        assert_eq!(
            sha256_hex(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
    }
}
