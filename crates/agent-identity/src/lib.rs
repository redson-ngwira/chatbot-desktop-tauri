//! Agent identity: the stable id and human-facing name of one agent.
//!
//! Deliberately minimal — an [`AgentIdentity`] is just an `agent_id` and
//! a `display_name`. Minting ids from a counter or adopting a caller-chosen
//! string is the caller's decision; this crate formats labels and holds
//! no registry.

use serde::{Deserialize, Serialize};

/// Identity of a single agent instance.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AgentIdentity {
    pub agent_id: String,
    pub display_name: String,
}

impl AgentIdentity {
    /// Identity with an explicit id and display name. A blank display
    /// name falls back to the id.
    pub fn new(agent_id: impl Into<String>, display_name: impl Into<String>) -> Self {
        let agent_id = agent_id.into();
        let display_name = display_name.into();
        let display_name = if display_name.trim().is_empty() {
            agent_id.clone()
        } else {
            display_name
        };
        Self {
            agent_id,
            display_name,
        }
    }

    /// Identity from a caller-chosen id string; the display name is the id.
    pub fn from_id(agent_id: impl Into<String>) -> Self {
        let agent_id = agent_id.into();
        Self {
            display_name: agent_id.clone(),
            agent_id,
        }
    }

    /// Mint an identity from a counter: id and display name are both
    /// `agent-{counter}` (e.g. counter 3 -> `agent-3`).
    pub fn mint(counter: u64) -> Self {
        Self::from_id(format!("agent-{counter}"))
    }

    /// Builder-style replacement of the display name (blank keeps the
    /// current name). The `agent_id` never changes.
    pub fn with_display_name(mut self, display_name: impl Into<String>) -> Self {
        let display_name = display_name.into();
        if !display_name.trim().is_empty() {
            self.display_name = display_name;
        }
        self
    }

    /// `"{display_name} ({agent_id})"` label for session displays, e.g.
    /// `"Scout (agent-3)"`. Falls back to the id alone when the display
    /// name is blank, and to the display name alone when the id is blank.
    pub fn session_label(&self) -> String {
        let name = if self.display_name.trim().is_empty() {
            self.agent_id.as_str()
        } else {
            self.display_name.as_str()
        };
        if self.agent_id.trim().is_empty() {
            name.to_owned()
        } else {
            format!("{name} ({})", self.agent_id)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mint_from_counter_formats_agent_n() {
        let identity = AgentIdentity::mint(3);
        assert_eq!(identity.agent_id, "agent-3");
        assert_eq!(identity.display_name, "agent-3");
        assert_eq!(identity.session_label(), "agent-3 (agent-3)");
    }

    #[test]
    fn from_id_uses_the_string_for_both_fields() {
        let identity = AgentIdentity::from_id("runner-7");
        assert_eq!(identity.agent_id, "runner-7");
        assert_eq!(identity.display_name, "runner-7");
    }

    #[test]
    fn session_label_is_name_paren_id() {
        let identity = AgentIdentity::new("agent-3", "Scout");
        assert_eq!(identity.session_label(), "Scout (agent-3)");
    }

    #[test]
    fn blank_display_name_falls_back_to_id() {
        let identity = AgentIdentity::new("agent-9", "  ");
        assert_eq!(identity.display_name, "agent-9");
        assert_eq!(identity.session_label(), "agent-9 (agent-9)");

        let renamed = AgentIdentity::mint(1).with_display_name("Lead");
        assert_eq!(renamed.agent_id, "agent-1", "renaming never changes the id");
        assert_eq!(renamed.session_label(), "Lead (agent-1)");
    }
}
