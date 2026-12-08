//! Element picking: what the host reports for a point in the page.

use serde::{Deserialize, Serialize};

/// Axis-aligned rectangle in CSS pixels (page or viewport space,
/// as reported by the host driver).
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Rect {
    /// Left edge.
    pub x: f64,
    /// Top edge.
    pub y: f64,
    /// Width.
    pub w: f64,
    /// Height.
    pub h: f64,
}

impl Rect {
    /// Right edge (`x + w`).
    pub fn right(&self) -> f64 {
        self.x + self.w
    }

    /// Bottom edge (`y + h`).
    pub fn bottom(&self) -> f64 {
        self.y + self.h
    }
}

/// Maximum characters of element text kept in [`PickedElement::display_label`].
pub const LABEL_TEXT_MAX: usize = 24;

/// An element the user (or agent) picked in the browser pane.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PickedElement {
    /// CSS selector identifying the element, best-effort from the host.
    pub selector: String,
    /// Tag name, e.g. `"div"`, `"button"`.
    pub tag: String,
    /// Visible text content (may be empty for non-text elements).
    pub text: String,
    /// Bounding rect in CSS pixels.
    pub rect: Rect,
}

impl PickedElement {
    /// Compact human label: `tag "text"`, with text trimmed and
    /// truncated to [`LABEL_TEXT_MAX`] chars (`…` appended inside
    /// the quotes when truncated). E.g. `button "Sign in"`,
    /// `div "a very long piece of tex…"`.
    pub fn display_label(&self) -> String {
        let trimmed = self.text.trim();
        let char_count = trimmed.chars().count();
        let shown: String = if char_count > LABEL_TEXT_MAX {
            let mut head: String = trimmed.chars().take(LABEL_TEXT_MAX).collect();
            head.push('…');
            head
        } else {
            trimmed.to_string()
        };
        format!("{} \"{}\"", self.tag, shown)
    }
}

/// Tiny CSS-identifier escaper for building selectors from picked
/// parts: alphanumerics, `-` and `_` pass through; every other
/// character is backslash-escaped.
///
/// This is a deliberately small helper, **not** a full `CSS.escape`
/// implementation (leading digits, lone `-`, NUL/control handling
/// are out of scope). Use it for display/selector assembly where a
/// stray space or `:` would otherwise break the selector.
pub fn selector_escape(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for ch in value.chars() {
        if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' {
            out.push(ch);
        } else {
            out.push('\\');
            out.push(ch);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn picked(tag: &str, text: &str) -> PickedElement {
        PickedElement {
            selector: format!("#{tag}"),
            tag: tag.into(),
            text: text.into(),
            rect: Rect {
                x: 1.0,
                y: 2.0,
                w: 30.0,
                h: 40.0,
            },
        }
    }

    #[test]
    fn label_is_tag_space_quoted_text() {
        assert_eq!(
            picked("button", "Sign in").display_label(),
            "button \"Sign in\""
        );
        assert_eq!(
            picked("div", "  padded  ").display_label(),
            "div \"padded\""
        );
        assert_eq!(picked("img", "").display_label(), "img \"\"");
    }

    #[test]
    fn label_truncates_long_text_on_char_boundary() {
        let long = "a very long piece of text indeed";
        let label = picked("div", long).display_label();
        // 24 chars + ellipsis, inside the quotes.
        assert_eq!(label, "div \"a very long piece of tex…\"");

        // Multibyte chars must not split mid-codepoint.
        let uni = "é".repeat(30);
        let label = picked("p", &uni).display_label();
        let expected = format!("p \"{}…\"", "é".repeat(LABEL_TEXT_MAX));
        assert_eq!(label, expected);
    }

    #[test]
    fn selector_escape_passes_ident_chars_and_escapes_rest() {
        assert_eq!(selector_escape("plain-1_2"), "plain-1_2");
        assert_eq!(selector_escape("foo bar:baz"), "foo\\ bar\\:baz");
        assert_eq!(selector_escape("#id.cls"), "\\#id\\.cls");
        assert_eq!(selector_escape(""), "");
    }

    #[test]
    fn rect_edges_and_serde() {
        let picked_el = picked("div", "x");
        assert_eq!(picked_el.rect.right(), 31.0);
        assert_eq!(picked_el.rect.bottom(), 42.0);
        let json = serde_json::to_string(&picked_el).expect("serialize");
        let back: PickedElement = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, picked_el);
    }
}
