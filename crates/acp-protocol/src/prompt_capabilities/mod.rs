//! Capabilities of the prompt channel.

use serde::{Deserialize, Serialize};

/// Boolean capability flags for prompt content. All default to `false`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct PromptCapabilities {
    /// Whether image content is accepted.
    pub images: bool,
    /// Whether tool-use content is accepted.
    pub tools: bool,
    /// Whether streamed responses are supported.
    pub streaming: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_are_false_and_roundtrip() {
        assert_eq!(
            PromptCapabilities::default(),
            PromptCapabilities {
                images: false,
                tools: false,
                streaming: false,
            }
        );
        let parsed: PromptCapabilities = serde_json::from_str("{}").expect("deserialize");
        assert_eq!(parsed, PromptCapabilities::default());

        let caps = PromptCapabilities {
            images: true,
            tools: false,
            streaming: true,
        };
        let back: PromptCapabilities =
            serde_json::from_str(&serde_json::to_string(&caps).expect("serialize"))
                .expect("deserialize");
        assert_eq!(back, caps);
    }
}
