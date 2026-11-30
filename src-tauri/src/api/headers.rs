use reqwest::header::{COOKIE, HeaderMap, HeaderName, HeaderValue};

use crate::cookies::CookieJar;

const SKIP: &[&str] = &[
    "host",
    "content-length",
    "origin",
    "sec-fetch-site",
    "sec-fetch-mode",
    "sec-fetch-dest",
    "connection",
    "transfer-encoding",
    "accept-encoding",
];

/// Build the upstream headers. Browser-only and hop-by-hop fields are removed;
/// the Rust client is the trusted party, not a web page.
pub(crate) async fn outgoing(
    headers: Vec<(String, String)>,
    jar: &CookieJar,
    path: &str,
) -> HeaderMap {
    let mut result = HeaderMap::new();
    for (name, value) in headers {
        let name = name.to_ascii_lowercase();
        if SKIP.contains(&name.as_str()) {
            continue;
        }
        let (Ok(name), Ok(value)) = (
            HeaderName::from_bytes(name.as_bytes()),
            HeaderValue::from_str(&value),
        ) else {
            continue;
        };
        result.insert(name, value);
    }
    // reqwest is built without decompression features here; ask the origin for
    // plain bytes so no compressed body is handed to the webview as JSON.
    result.insert(
        reqwest::header::ACCEPT_ENCODING,
        HeaderValue::from_static("identity"),
    );
    if let Some(cookie) = crate::cookies::header(jar, path).await {
        if let Ok(value) = HeaderValue::from_str(&cookie) {
            result.insert(COOKIE, value);
        }
    }
    result
}

/// Copy response headers back to the webview, excluding transport metadata and
/// cookies (the Rust jar owns those).
pub(crate) fn response_headers(headers: &HeaderMap) -> Vec<(String, String)> {
    let mut result = Vec::new();
    for (name, value) in headers {
        let name = name.as_str();
        if matches!(
            name,
            "content-length"
                | "content-encoding"
                | "transfer-encoding"
                | "connection"
                | "set-cookie"
        ) {
            continue;
        }
        if let Ok(value) = value.to_str() {
            result.push((name.to_string(), value.to_string()));
        }
    }
    result
}
