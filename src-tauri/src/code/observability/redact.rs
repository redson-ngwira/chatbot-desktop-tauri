//! Redaction rules for the bounded tracing ring (RP-U15, E3-style):
//! sensitive field names, bearer/header/URL-param/`sk-…` value
//! scrubbing, home-prefix collapse, CR/LF flattening, and the
//! per-record character cap. Shared by the subscriber sink and the
//! RP-H8a audit-pair writer (same caps, same rules).

/// Field names whose values never reach the ring (E3: never headers,
/// cookies, tokens, or secret-URL params). Substring match on the
/// lowercased name, so `access_token`, `x-api-key`-style variants
/// (`apikey`) are caught without a name registry.
pub(super) fn is_sensitive_field(name: &str) -> bool {
    let lower = name.to_lowercase();
    [
        "cookie",
        "authorization",
        "token",
        "secret",
        "password",
        "passwd",
        "api_key",
        "apikey",
        "credential",
        "session",
    ]
    .iter()
    .any(|needle| lower.contains(needle))
}

/// Render collected `(name, value)` fields, redacting sensitive names.
pub(super) fn render_fields(fields: &[(String, String)]) -> String {
    fields
        .iter()
        .map(|(name, value)| {
            if is_sensitive_field(name) {
                format!("{name}=[REDACTED]")
            } else {
                format!("{name}={value}")
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// Case-insensitive substring search returning the byte index in
/// `text` (inputs are ≤ record caps, so the scan stays tiny). Both
/// sides are compared in fully-lowercased char space; the returned
/// index is the original byte offset of the match start.
fn find_ci(text: &str, needle: &str) -> Option<usize> {
    let needle_lc: Vec<char> = needle.chars().flat_map(char::to_lowercase).collect();
    if needle_lc.is_empty() {
        return None;
    }
    // (byte index in `text`, lowercased char) per original char.
    let mut haystack: Vec<(usize, char)> = Vec::new();
    for (index, c) in text.char_indices() {
        for lowered in c.to_lowercase() {
            haystack.push((index, lowered));
        }
    }
    if needle_lc.len() > haystack.len() {
        return None;
    }
    haystack
        .windows(needle_lc.len())
        .find(|window| window.iter().map(|(_, c)| *c).eq(needle_lc.iter().copied()))
        .map(|window| window[0].0)
}

fn scrub_run(
    text: &str,
    needle: &str,
    keep_prefix: bool,
    is_value_char: impl Fn(char) -> bool,
    replacement: &str,
) -> String {
    let mut out = text.to_owned();
    let mut cursor = 0usize;
    while let Some(rel) = find_ci(&out[cursor..], needle) {
        let start = cursor + rel;
        let value_start = start + needle.len();
        let value_end = out[value_start..]
            .char_indices()
            .find(|(_, c)| !is_value_char(*c))
            .map_or(out.len(), |(off, _)| value_start + off);
        if value_end == value_start {
            cursor = value_start;
            continue;
        }
        let mut replaced = String::with_capacity(out.len());
        replaced.push_str(&out[..start]);
        if keep_prefix {
            replaced.push_str(&out[start..value_start]);
        }
        replaced.push_str(replacement);
        cursor = replaced.len();
        replaced.push_str(&out[value_end..]);
        out = replaced;
    }
    out
}

fn scrub_param_values(text: &str) -> String {
    // Query-param style secrets. The preceding-char boundary keeps
    // ordinary words (`design=`) from being mistaken for `sig=`.
    let mut out = text.to_owned();
    for needle in [
        "token=",
        "access_token=",
        "api_key=",
        "apikey=",
        "password=",
        "sig=",
    ] {
        let mut cursor = 0usize;
        while let Some(rel) = find_ci(&out[cursor..], needle) {
            let start = cursor + rel;
            let boundary_ok = start == 0
                || out[..start]
                    .chars()
                    .next_back()
                    .is_some_and(|c| matches!(c, '?' | '&' | ' ' | '"' | '\'' | ',' | ';'));
            if !boundary_ok {
                cursor = start + needle.len();
                continue;
            }
            let value_start = start + needle.len();
            let value_end = out[value_start..]
                .char_indices()
                .find(|(_, c)| matches!(c, '&' | ' ' | '"' | '\'' | ',' | ';'))
                .map_or(out.len(), |(off, _)| value_start + off);
            if value_end > value_start {
                let mut replaced = String::with_capacity(out.len());
                replaced.push_str(&out[..value_start]);
                replaced.push_str("[REDACTED]");
                cursor = replaced.len();
                replaced.push_str(&out[value_end..]);
                out = replaced;
            } else {
                cursor = value_start;
            }
        }
    }
    out
}

/// The E3-style value scrub applied to every rendered record (and
/// reusable by the RP-H8a audit writer): home-prefix collapse,
/// CR/LF flattening, bearer/header/param/`sk-…` secret scrubbing,
/// then the per-record character cap. Field-name redaction happens
/// earlier, in the visitor; this is defence in depth on values.
pub fn redact_text(text: &str, home: Option<&str>) -> String {
    let collapsed = match home {
        Some(prefix) if !prefix.is_empty() => text.replace(prefix, "~"),
        _ => text.to_owned(),
    };
    let flat: String = collapsed
        .chars()
        .map(|c| {
            if matches!(c, '\r' | '\n' | '\t') {
                ' '
            } else {
                c
            }
        })
        .collect();
    let mut out = flat;
    for header in ["authorization:", "set-cookie:", "cookie:"] {
        out = scrub_run(
            &out,
            header,
            true,
            |c| !matches!(c, ';' | '"'),
            " [REDACTED]",
        );
    }
    out = scrub_run(
        &out,
        "bearer ",
        true,
        |c| c.is_ascii_alphanumeric() || matches!(c, '-' | '.' | '_' | '~' | '+' | '/' | '='),
        "[REDACTED]",
    );
    out = scrub_param_values(&out);
    out = scrub_run(
        &out,
        "sk-",
        true,
        |c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'),
        "REDACTED",
    );
    if out.chars().count() > super::MAX_RECORD_CHARS {
        let cut: String = out.chars().take(super::MAX_RECORD_CHARS).collect();
        out = format!("{cut}...[truncated]");
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redact_text_scrubs_each_named_shape() {
        let cases = [
            ("Authorization: Bearer tok_12345678", "tok_12345678"),
            ("run ?api_key=keyvalue99&next=1", "keyvalue99"),
            ("leaked sk-ABCDEFGH12345678 end", "ABCDEFGH12345678"),
            ("design=visible", "visible"), // boundary guard keeps this
        ];
        for (input, secret) in cases {
            let out = redact_text(input, None);
            let leaked = secret != "visible" && out.contains(secret);
            assert!(!leaked, "{input:?} leaked {secret:?} -> {out:?}");
        }
        assert_eq!(redact_text("design=visible", None), "design=visible");
        let long = redact_text(&"y".repeat(5000), None);
        assert!(
            long.ends_with("...[truncated]"),
            "cap marker: {}",
            &long[..40]
        );
    }

    #[test]
    fn sensitive_field_names_match_by_substring() {
        for name in [
            "token",
            "access_token",
            "cookie",
            "Authorization",
            "api_key",
            "session_id",
        ] {
            assert!(is_sensitive_field(name), "{name}");
        }
        for name in ["path", "outcome", "ticket_id"] {
            assert!(!is_sensitive_field(name), "{name}");
        }
    }
}
