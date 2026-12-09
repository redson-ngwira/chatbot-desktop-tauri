//! types — thread wire types for the host surface.
//!
//! The thread shapes are the shared `redchats-protocol` DTOs, re-used
//! as-is so the host wire form stays byte-identical to the frontend
//! contract. [`ThreadSummary`] is the sidebar row a `thread/list` /
//! `thread/create` response carries; it is exactly
//! [`redchats_protocol::SessionItem`], under the host-surface name.

pub use redchats_protocol::{Message, SessionItem};

/// Sidebar-facing thread row (`thread/list` entries, `thread/create`
/// result). Alias of [`SessionItem`] — same type, same wire form.
pub type ThreadSummary = SessionItem;

/// Alias of [`SessionItem`] for call sites that speak of thread items.
pub type ThreadItem = SessionItem;

/// One chat message in a `thread/messages` result. Alias of
/// [`redchats_protocol::Message`].
pub type ThreadMessage = Message;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn thread_summary_is_session_item_on_the_wire() {
        let summary: ThreadSummary = SessionItem {
            id: "new-chat-1".into(),
            title: "Alpha".into(),
            updated_label: "now".into(),
            status: Some("done".into()),
            unread: false,
            pinned: false,
            root: None,
        };
        let json = serde_json::to_string(&summary).unwrap();
        assert_eq!(serde_json::from_str::<SessionItem>(&json).unwrap(), summary);
    }
}
