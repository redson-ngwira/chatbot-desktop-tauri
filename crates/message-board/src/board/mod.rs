//! In-memory multi-agent message board with per-agent read tracking.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};

/// One message on the board. `to: None` is a broadcast every agent's
/// inbox receives; `to: Some(agent)` directs the message to that agent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BoardMessage {
    pub id: String,
    pub from: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<String>,
    pub text: String,
    pub ts_ms: u64,
}

/// An append-only board of [`BoardMessage`]s plus, per agent, the set of
/// message ids that agent has read. In memory only; no I/O.
#[derive(Debug, Clone, Default)]
pub struct MessageBoard {
    messages: Vec<BoardMessage>,
    read: HashSet<(String, String)>,
    next_id: u64,
}

impl MessageBoard {
    pub fn new() -> Self {
        Self {
            messages: Vec::new(),
            read: HashSet::new(),
            next_id: 1,
        }
    }

    /// Post a message and return its id (`msg-{n}`, n starting at 1).
    ///
    /// `to: None` broadcasts; `to: Some(agent)` directs the message.
    /// Ids are never reused.
    pub fn post(
        &mut self,
        from: impl Into<String>,
        to: Option<String>,
        text: impl Into<String>,
        ts_ms: u64,
    ) -> String {
        let id = format!("msg-{}", self.next_id);
        self.next_id += 1;
        self.messages.push(BoardMessage {
            id: id.clone(),
            from: from.into(),
            to,
            text: text.into(),
            ts_ms,
        });
        id
    }

    /// Everything `agent` can see — broadcasts plus messages directed at
    /// them — oldest first (posting order).
    pub fn inbox(&self, agent: &str) -> Vec<&BoardMessage> {
        self.messages
            .iter()
            .filter(|m| match &m.to {
                None => true,
                Some(to) => to == agent,
            })
            .collect()
    }

    /// Mark `message_id` as read by `agent`. Returns false when no such
    /// message exists on the board.
    pub fn mark_read(&mut self, agent: &str, message_id: &str) -> bool {
        if !self.messages.iter().any(|m| m.id == message_id) {
            return false;
        }
        self.read.insert((agent.to_owned(), message_id.to_owned()));
        true
    }

    /// Whether `agent` has read `message_id`.
    pub fn is_read(&self, agent: &str, message_id: &str) -> bool {
        self.read
            .contains(&(agent.to_owned(), message_id.to_owned()))
    }

    /// Inbox messages `agent` has not read yet, oldest first.
    pub fn unread(&self, agent: &str) -> Vec<&BoardMessage> {
        self.inbox(agent)
            .into_iter()
            .filter(|m| !self.is_read(agent, &m.id))
            .collect()
    }

    /// Number of unread messages for `agent`.
    pub fn unread_count(&self, agent: &str) -> usize {
        self.unread(agent).len()
    }

    /// All messages on the board, in posting order.
    pub fn messages(&self) -> &[BoardMessage] {
        &self.messages
    }

    pub fn len(&self) -> usize {
        self.messages.len()
    }

    pub fn is_empty(&self) -> bool {
        self.messages.is_empty()
    }
}
