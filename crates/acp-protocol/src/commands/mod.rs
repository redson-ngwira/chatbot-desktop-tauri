//! Slash commands advertised by an agent.

use serde::{Deserialize, Serialize};

/// A slash command available in a session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SlashCommand {
    /// Command name, without a leading slash.
    pub name: String,
    /// Human-readable description.
    pub description: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slash_command_roundtrip() {
        let cmd = SlashCommand {
            name: "compact".to_string(),
            description: "Compact the conversation".to_string(),
        };
        let back: SlashCommand =
            serde_json::from_str(&serde_json::to_string(&cmd).expect("serialize"))
                .expect("deserialize");
        assert_eq!(back, cmd);
    }
}
