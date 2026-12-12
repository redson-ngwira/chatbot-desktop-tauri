//! Host-side `web_fetch`: one bounded GET whose readable text goes
//! back to the model. Runs on the user's machine (reqwest blocking),
//! so localhost dev docs work and the backend never becomes an SSRF
//! surface. Cloud-metadata destinations are refused outright.

use std::io::Read;
use std::time::Duration;

const MAX_BYTES: usize = 1024 * 1024;
const MAX_TEXT_CHARS: usize = 12_000;
const TIMEOUT: Duration = Duration::from_secs(20);

pub(crate) fn fetch_url_text(raw_url: &str) -> Result<String, String> {
    let url = raw_url.trim();
    let parsed = url::Url::parse(url).map_err(|_| "Invalid URL.".to_owned())?;
    match parsed.scheme() {
        "http" | "https" => {}
        _ => return Err("Only http(s) URLs can be fetched.".to_owned()),
    }
    let host = parsed.host_str().unwrap_or_default().to_lowercase();
    if host.is_empty()
        || host == "169.254.169.254"
        || host == "metadata.google.internal"
        || host == "metadata"
    {
        return Err("Refusing to fetch a cloud metadata address.".to_owned());
    }
    let client = reqwest::blocking::Client::builder()
        .timeout(TIMEOUT)
        .redirect(reqwest::redirect::Policy::limited(5))
        .user_agent("Redchats-Agent/1.0")
        .build()
        .map_err(|e| format!("fetch client unavailable: {e}"))?;
    let mut response = client.get(parsed.as_str()).send().map_err(|e| {
        if e.is_connect() || e.is_timeout() {
            "fetch failed: could not reach the host (connection error or timeout)".to_owned()
        } else {
            format!("fetch failed: HTTP transport error (status: {:?})", e.status())
        }
    })?;
    let status = response.status();
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default()
        .to_owned();
    let mut bytes = Vec::new();
    response
        .read_to_end(&mut bytes)
        .map_err(|e| format!("fetch read failed: {e}"))?;
    let truncated = bytes.len() > MAX_BYTES;
    if bytes.len() > MAX_BYTES {
        bytes.truncate(MAX_BYTES);
    }
    let raw = String::from_utf8_lossy(&bytes).into_owned();
    let is_html = content_type.contains("text/html") || raw.trim_start().starts_with('<');
    let text = if is_html { html_to_text(&raw) } else { raw };
    let mut text: String = text.chars().take(MAX_TEXT_CHARS).collect();
    if truncated || text.chars().count() >= MAX_TEXT_CHARS {
        text.push_str("\n…(truncated)");
    }
    Ok(format!("Fetched {url} (HTTP {status}, {content_type}):\n{text}"))
}

/// Single-pass HTML → text: drop script/style blocks and tags,
/// decode the common entities, collapse whitespace runs.
fn html_to_text(html: &str) -> String {
    let lower = html.to_lowercase();
    let bytes = html.as_bytes();
    let mut out = String::with_capacity(html.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'<' {
            // Script/style block: skip to its close tag.
            let mut skipped = false;
            for open in ["<script", "<style"] {
                if lower[i..].starts_with(open) {
                    let close = format!("</{}", &open[1..]);
                    match lower[i..].find(&close) {
                        Some(rel) => {
                            i += rel + close.len();
                            if i < bytes.len() && bytes[i] == b'>' {
                                i += 1;
                            }
                        }
                        None => i = bytes.len(),
                    }
                    skipped = true;
                    break;
                }
            }
            if skipped {
                continue;
            }
            match html[i..].find('>') {
                Some(rel) => {
                    i += rel + 1;
                    out.push(' ');
                }
                None => break,
            }
        } else {
            // Copy one char (UTF-8 safe via char_indices stride).
            let ch_len = html[i..].chars().next().map(char::len_utf8).unwrap_or(1);
            out.push_str(&html[i..i + ch_len]);
            i += ch_len;
        }
    }
    let decoded = out
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&nbsp;", " ");
    decoded.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    use super::html_to_text;

    #[test]
    fn strips_scripts_tags_and_entities() {
        let html = "<html><head><style>body{color:red}</style><script>var x=1;</script></head><body><h1>Hi &amp; bye</h1><p>Text <b>bold</b></p></body></html>";
        assert_eq!(html_to_text(html), "Hi & bye Text bold");
    }
}
