//! Terminal output and commands.

use serde::{Deserialize, Serialize};

/// Output produced by a terminal session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalOutput {
    /// Terminal the output came from (wire: `terminalId`).
    pub terminal_id: String,
    /// Raw output data.
    pub data: String,
}

/// A command to run in a terminal.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TerminalCommand {
    /// Program to run.
    pub command: String,
    /// Arguments passed to the program.
    pub args: Vec<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn terminal_roundtrip() {
        let output = TerminalOutput {
            terminal_id: "t-1".to_string(),
            data: "hello\n".to_string(),
        };
        let json = serde_json::to_string(&output).expect("serialize");
        assert!(json.contains(r#""terminalId":"t-1""#), "{json}");
        let back: TerminalOutput = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, output);

        let cmd = TerminalCommand {
            command: "cargo".to_string(),
            args: vec!["test".to_string(), "-p".to_string(), "x".to_string()],
        };
        let back: TerminalCommand =
            serde_json::from_str(&serde_json::to_string(&cmd).expect("serialize"))
                .expect("deserialize");
        assert_eq!(back, cmd);
    }
}
