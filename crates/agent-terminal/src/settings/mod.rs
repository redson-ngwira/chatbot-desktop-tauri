//! Terminal settings persisted by the host and handed to
//! [`crate::pty::TerminalSession`].

use serde::{Deserialize, Serialize};

/// Shell program and scrollback bound for a terminal session.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct TerminalSettings {
    /// Shell program to spawn, e.g. `"sh"` or `"/bin/bash"`.
    /// `None` means the platform default ([`Self::shell_or_default`]).
    #[serde(default)]
    pub shell: Option<String>,
    /// Scrollback lines retained per session.
    pub scrollback_lines: usize,
}

impl Default for TerminalSettings {
    /// Default shell (`None` → `"sh"`) and 1024 retained lines.
    fn default() -> Self {
        Self {
            shell: None,
            scrollback_lines: 1024,
        }
    }
}

impl TerminalSettings {
    /// Configured shell, or `"sh"` when unset. `"sh"` is the honest
    /// fallback on every platform here; there is no PTY layer that
    /// would need a login-shell invocation.
    pub fn shell_or_default(&self) -> &str {
        self.shell.as_deref().unwrap_or("sh")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_is_sh_and_1024_lines() {
        let settings = TerminalSettings::default();
        assert_eq!(settings.shell, None);
        assert_eq!(settings.shell_or_default(), "sh");
        assert_eq!(settings.scrollback_lines, 1024);
    }

    #[test]
    fn configured_shell_wins() {
        let settings = TerminalSettings {
            shell: Some("/bin/bash".into()),
            scrollback_lines: 42,
        };
        assert_eq!(settings.shell_or_default(), "/bin/bash");
        assert_eq!(settings.scrollback_lines, 42);
    }
}
