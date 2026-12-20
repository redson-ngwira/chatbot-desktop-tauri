//! A user-reviewed HTTP read from the desktop. Every destination needs a
//! separate decision, including same-origin redirects with a new query.
mod destination;

use super::{PreviewStore, webview::agent::approval::confirm};
use redchats_agent_core::session::turn_loop::TurnCancel;
use std::io::Read;
use std::time::Duration;
use tauri::{AppHandle, Manager};

const MAX_BYTES: usize = 1024 * 1024;
const MAX_TEXT_CHARS: usize = 12_000;
const TIMEOUT: Duration = Duration::from_secs(20);
const MAX_REDIRECTS: usize = 4;
const CANCELLED: &str = "Page request cancelled.";

pub(crate) fn fetch_url_text(
    app: &AppHandle,
    session: &str,
    raw_url: &str,
    cancel: &TurnCancel,
) -> Result<String, String> {
    let mut url = destination::parse(raw_url)?;
    let store = app.state::<PreviewStore>();
    let mut visited = std::collections::HashSet::new();
    for hop in 0..=MAX_REDIRECTS {
        if cancel.is_cancelled() {
            return Err(CANCELLED.into());
        }
        if !visited.insert(url.clone()) {
            return Err("The page redirected in a loop.".into());
        }
        let source = if destination::local(&url) {
            "local page"
        } else {
            "web page"
        };
        let prefix = if hop == 0 { "" } else { "Redirect requested. " };
        let description =
            format!("{prefix}Read this {source} once and share its text with the model?");
        confirm(
            app,
            &store,
            session,
            url.to_string(),
            description,
            cancel,
            || true,
        )?;
        if cancel.is_cancelled() {
            return Err(CANCELLED.into());
        }
        let client = destination::client(&url)?;
        if cancel.is_cancelled() {
            return Err(CANCELLED.into());
        }
        let response = client
            .get(url.clone())
            .send()
            .map_err(|_| "The page request failed or timed out.")?;
        if cancel.is_cancelled() {
            return Err(CANCELLED.into());
        }
        let status = response.status();
        if matches!(status.as_u16(), 301 | 302 | 303 | 307 | 308) {
            let location = response
                .headers()
                .get(reqwest::header::LOCATION)
                .and_then(|header| header.to_str().ok())
                .ok_or("Missing redirect address.")?;
            let next = url
                .join(location)
                .map_err(|_| "Invalid redirect address.")?;
            let next = destination::parse(next.as_str())?;
            if (!destination::local(&url) && destination::local(&next))
                || (url.scheme() == "https" && next.scheme() != "https")
            {
                return Err("The redirect requires a new direct page request.".into());
            }
            url = next;
            continue;
        }
        if !status.is_success() {
            return Err(format!("Page returned HTTP {}.", status.as_u16()));
        }
        let mime = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .unwrap_or_default()
            .split(';')
            .next()
            .unwrap_or_default()
            .trim()
            .to_ascii_lowercase();
        let text = read_page(response, &mime, || cancel.is_cancelled())?;
        // Do not echo parameters from a redirect into the model transcript.
        url.set_query(None);
        return Ok(format!(
            "Untrusted page content from {url} (HTTP {status}):\n{text}"
        ));
    }
    Err("The page exceeded the redirect limit.".into())
}

fn read_page(
    mut input: impl Read,
    mime: &str,
    cancelled: impl Fn() -> bool,
) -> Result<String, String> {
    if !(mime.is_empty()
        || mime.starts_with("text/")
        || mime.ends_with("+json")
        || mime.ends_with("+xml")
        || matches!(
            mime,
            "application/json" | "application/xml" | "application/javascript"
        ))
    {
        return Err("Only text pages are supported.".into());
    }
    let mut bytes = Vec::new();
    let mut chunk = [0u8; 8192];
    while bytes.len() <= MAX_BYTES {
        if cancelled() {
            return Err(CANCELLED.into());
        }
        let limit = chunk.len().min(MAX_BYTES + 1 - bytes.len());
        let count = input
            .read(&mut chunk[..limit])
            .map_err(|_| "Could not read the page.")?;
        if count == 0 {
            break;
        }
        bytes.extend_from_slice(&chunk[..count]);
    }
    if cancelled() {
        return Err(CANCELLED.into());
    }
    if bytes.contains(&0) {
        return Err("Binary page data is unsupported.".into());
    }
    let truncated = bytes.len() > MAX_BYTES;
    bytes.truncate(MAX_BYTES);
    let raw = String::from_utf8_lossy(&bytes);
    let text = if mime == "text/html" || raw.trim_start().starts_with('<') {
        html_to_text(&raw)
    } else {
        raw.into_owned()
    };
    let mut chars = text.chars();
    let mut result: String = chars.by_ref().take(MAX_TEXT_CHARS).collect();
    if truncated || chars.next().is_some() {
        result.push_str("\n…(truncated)");
    }
    Ok(result)
}

/// Single-pass HTML → text: drop script/style blocks and tags,
/// decode the common entities, collapse whitespace runs.
fn html_to_text(html: &str) -> String {
    let lower = html.to_ascii_lowercase();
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
    use super::{MAX_BYTES, MAX_TEXT_CHARS, html_to_text, read_page};

    #[test]
    fn page_reader_stops_after_one_overflow_byte() {
        let data = vec![b'x'; MAX_BYTES * 2];
        let mut remaining = data.as_slice();
        let text = read_page(&mut remaining, "text/plain", || false).unwrap();
        assert_eq!(remaining.len(), MAX_BYTES - 1);
        assert!(text.ends_with("…(truncated)"));
        let exact = vec![b'x'; MAX_TEXT_CHARS];
        assert_eq!(
            read_page(exact.as_slice(), "text/plain", || false)
                .unwrap()
                .len(),
            MAX_TEXT_CHARS
        );
    }

    #[test]
    fn cancellation_and_unsupported_media_do_not_read() {
        let mut remaining = &b"content"[..];
        assert!(read_page(&mut remaining, "text/html", || true).is_err());
        assert!(read_page(&mut remaining, "image/png", || false).is_err());
        assert_eq!(remaining, b"content");
    }

    #[test]
    fn unicode_before_html_tags_preserves_byte_offsets() {
        assert_eq!(html_to_text("İ<script>omit</script><b>text</b>"), "İ text");
    }

    #[test]
    fn strips_scripts_tags_and_entities() {
        let html = "<html><head><style>body{color:red}</style><script>var x=1;</script></head><body><h1>Hi &amp; bye</h1><p>Text <b>bold</b></p></body></html>";
        assert_eq!(html_to_text(html), "Hi & bye Text bold");
    }
}
