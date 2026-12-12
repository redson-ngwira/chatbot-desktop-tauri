use super::error::{BlockedReason, PreviewError};
use serde::{Deserialize, Serialize};

/// RP-U27 pick payload (host half, F11 seam): one user-gesture
/// element pick, bounded and Rust-validated. No UI exists this wave.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RawPick {
    pub origin: String,
    pub tag: String,
    pub role: String,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub selector: Option<String>,
    pub rect: RawPickRect,
    /// Selection gesture: click | drag | adjust (absent on legacy picks).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub via: Option<String>,
}
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RawPickRect {
    pub left: f64,
    pub top: f64,
    pub width: f64,
    pub height: f64,
}
/// Validated pick (tag/role/text bounds, origin re-checked — RP-U27).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PickPayload {
    pub origin: String,
    pub tag: String,
    pub role: String,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub selector: Option<String>,
    pub rect: RawPickRect,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub via: Option<String>,
}
pub fn validate_pick_payload(
    raw: &RawPick,
    locked_origin: &str,
) -> Result<PickPayload, PreviewError> {
    if raw.origin != locked_origin {
        return Err(PreviewError::Blocked(BlockedReason::OffOrigin));
    }
    let tag_chars: Vec<char> = raw.tag.chars().collect();
    if tag_chars.is_empty() || tag_chars.len() > 32 || tag_chars.iter().any(|c| c.is_control()) {
        return Err(PreviewError::InvalidPick("tag is invalid"));
    }
    if raw.role.chars().count() > 32 || raw.role.chars().any(|c| c.is_control()) {
        return Err(PreviewError::InvalidPick("role is invalid"));
    }
    let bad_text_control = raw
        .text
        .chars()
        .any(|c| c.is_control() && !matches!(c, '\n' | '\t'));
    if raw.text.chars().count() > 200 || bad_text_control {
        return Err(PreviewError::InvalidPick("text is invalid"));
    }
    for value in [raw.rect.left, raw.rect.top, raw.rect.width, raw.rect.height] {
        if !value.is_finite() || value.abs() > 100_000.0 {
            return Err(PreviewError::InvalidPick("rect is invalid"));
        }
    }
    if raw.rect.width < 0.0 || raw.rect.height < 0.0 {
        return Err(PreviewError::InvalidPick("rect size is negative"));
    }
    if raw
        .selector
        .as_ref()
        .is_some_and(|selector| selector.len() > 400 || selector.chars().any(char::is_control))
    {
        return Err(PreviewError::InvalidPick("selector is invalid"));
    }
    if raw.via.as_deref().is_some_and(|via| via.len() > 16 || via.chars().any(char::is_control)) {
        return Err(PreviewError::InvalidPick("via is invalid"));
    }
    Ok(PickPayload {
        origin: raw.origin.clone(),
        tag: raw.tag.clone(),
        role: raw.role.clone(),
        text: raw.text.clone(),
        selector: raw.selector.clone(),
        rect: raw.rect.clone(),
        via: raw.via.clone(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    const ORIGIN: &str = "http://localhost:5173";

    #[test]
    fn pick_validation_bounds_and_origin() {
        let raw = RawPick {
            origin: ORIGIN.into(),
            tag: "button".into(),
            role: "button".into(),
            text: "Save".into(),
            selector: None,
            via: None,
            rect: RawPickRect {
                left: 1.0,
                top: 2.0,
                width: 80.0,
                height: 24.0,
            },
        };
        assert!(validate_pick_payload(&raw, ORIGIN).is_ok());
        let mut foreign = raw.clone();
        foreign.origin = "http://localhost:9999".into();
        assert_eq!(
            validate_pick_payload(&foreign, ORIGIN),
            Err(PreviewError::Blocked(BlockedReason::OffOrigin))
        );
        let mut oversize = raw;
        oversize.text = "x".repeat(201);
        assert!(validate_pick_payload(&oversize, ORIGIN).is_err());
    }
}
