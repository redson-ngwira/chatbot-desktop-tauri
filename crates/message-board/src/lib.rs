//! Agent message board coordination.
//!
//! [`MessageBoard`] holds broadcast and directed messages between
//! agents in memory. Each agent sees broadcasts plus messages addressed
//! to it ([`MessageBoard::inbox`]), and read state is tracked per
//! (agent, message) so [`MessageBoard::unread`] is agent-specific.

pub mod board;

pub use board::{BoardMessage, MessageBoard};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn broadcast_reaches_every_inbox_directed_only_its_recipient() {
        let mut board = MessageBoard::new();
        let broadcast = board.post("lead", None, "all hands", 100);
        let directed = board.post("lead", Some("scout".to_owned()), "check src/", 200);
        let other = board.post("scout", Some("lead".to_owned()), "done", 300);
        assert_eq!(
            (broadcast.as_str(), directed.as_str(), other.as_str()),
            ("msg-1", "msg-2", "msg-3")
        );

        let ids = |agent: &str| -> Vec<&str> {
            board.inbox(agent).iter().map(|m| m.id.as_str()).collect()
        };
        assert_eq!(ids("scout"), vec!["msg-1", "msg-2"], "broadcast + own");
        assert_eq!(ids("lead"), vec!["msg-1", "msg-3"], "broadcast + own");
        assert_eq!(ids("bystander"), vec!["msg-1"], "broadcast only");
    }

    #[test]
    fn inbox_is_oldest_first() {
        let mut board = MessageBoard::new();
        board.post("a", None, "first", 10);
        board.post("a", None, "second", 20);
        board.post("a", None, "third", 30);
        let texts: Vec<&str> = board
            .inbox("anyone")
            .iter()
            .map(|m| m.text.as_str())
            .collect();
        assert_eq!(texts, vec!["first", "second", "third"]);
    }

    #[test]
    fn unread_tracks_read_state_per_agent() {
        let mut board = MessageBoard::new();
        let m1 = board.post("lead", None, "broadcast", 100);
        let m2 = board.post("lead", Some("scout".to_owned()), "directed", 200);

        assert_eq!(board.unread_count("scout"), 2);
        assert_eq!(board.unread_count("lead"), 1, "lead only has the broadcast");

        assert!(board.mark_read("scout", &m1));
        assert!(board.is_read("scout", &m1));
        assert!(!board.is_read("lead", &m1), "read state is per agent");
        assert_eq!(
            board
                .unread("scout")
                .iter()
                .map(|m| m.id.as_str())
                .collect::<Vec<_>>(),
            vec![m2.as_str()]
        );

        assert!(board.mark_read("scout", &m2));
        assert!(board.unread("scout").is_empty());
        assert!(
            !board.mark_read("scout", "msg-999"),
            "unknown id is not marked"
        );
        assert_eq!(board.len(), 2);
    }
}
