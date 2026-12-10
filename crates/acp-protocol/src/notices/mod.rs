//! Notices surfaced to the user.

use serde::{Deserialize, Serialize};

/// Severity of a [`Notice`]. Wire forms: `info`, `warn`, `error`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum NoticeLevel {
    /// Informational notice.
    Info,
    /// Warning notice.
    Warn,
    /// Error notice.
    Error,
}

/// A notice with a title and a message body.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Notice {
    /// Severity of the notice.
    pub level: NoticeLevel,
    /// Short headline.
    pub title: String,
    /// Longer message body.
    pub message: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn notice_roundtrip_and_levels() {
        for (level, wire) in [
            (NoticeLevel::Info, "info"),
            (NoticeLevel::Warn, "warn"),
            (NoticeLevel::Error, "error"),
        ] {
            let notice = Notice {
                level,
                title: "Title".to_string(),
                message: "Body".to_string(),
            };
            let json = serde_json::to_string(&notice).expect("serialize");
            assert!(json.contains(&format!(r#""level":"{wire}""#)), "{json}");
            let back: Notice = serde_json::from_str(&json).expect("deserialize");
            assert_eq!(back, notice);
        }
    }
}
