//! Approval-context assembly from chat transcripts.
//!
//! [`build_approval_context`] renders, in order, a `[tool call]`
//! section naming the tool, a `[command]` section with the command
//! being approved, and a `[recent conversation]` section with the
//! most recent user/assistant messages in chronological order.
//!
//! Bounds: only the last [`RECENT_MESSAGE_LIMIT`] user/assistant
//! messages are included; each message text is truncated to
//! [`PER_MESSAGE_CHAR_LIMIT`] chars (with a trailing `…` when cut);
//! the assembled block is capped at `max_chars` chars by cutting the
//! tail and appending a `[truncated]` marker.
//!
//! Secrets are **not** special-cased here: no pattern matching, no
//! redaction. The host redacts before calling — by the time text
//! reaches this function it is treated as displayable verbatim.

use redchats_protocol::Message;

/// Maximum messages taken from the tail of the transcript
/// (user/assistant only; other kinds never count toward it).
pub const RECENT_MESSAGE_LIMIT: usize = 10;

/// Maximum chars of any single conversation message kept verbatim.
pub const PER_MESSAGE_CHAR_LIMIT: usize = 500;

const TRUNCATION_MARKER: &str = "\n[truncated]";

/// Build the guardian approval context block for a pending tool call.
///
/// Layout:
///
/// ```text
/// [tool call]
/// <tool>
///
/// [command]
/// <command>
///
/// [recent conversation]
/// user: <text>
/// assistant: <text>
/// ```
///
/// * Recent conversation = the last [`RECENT_MESSAGE_LIMIT`]
///   user/assistant messages, oldest first. Tool/plan/artifact
///   messages are excluded. With no such messages the section holds
///   `(no recent conversation)`.
/// * Each message text is truncated to [`PER_MESSAGE_CHAR_LIMIT`]
///   chars, plus a trailing `…` when truncated.
/// * The whole block is capped at `max_chars` chars: when it must be
///   cut, the tail is replaced by a `[truncated]` marker so the result
///   is never longer than `max_chars` (and `max_chars == 0` yields an
///   empty string). All counting is in Unicode scalar values
///   (`char`s), never bytes, so truncation cannot split a character.
///
/// `tool` and `command` are not truncated individually — only the
/// total cap applies to them. Secrets are **not** special-cased: the
/// host redacts before calling, so everything passed in is rendered
/// verbatim (subject only to the length bounds above).
pub fn build_approval_context(
    messages: &[Message],
    command: &str,
    tool: &str,
    max_chars: usize,
) -> String {
    let mut out = String::new();
    out.push_str("[tool call]\n");
    out.push_str(tool);
    out.push_str("\n\n[command]\n");
    out.push_str(command);
    out.push_str("\n\n[recent conversation]\n");

    let recent = recent_messages(messages);
    if recent.is_empty() {
        out.push_str("(no recent conversation)");
    } else {
        for (index, (role, text)) in recent.iter().enumerate() {
            if index > 0 {
                out.push('\n');
            }
            out.push_str(role);
            out.push_str(": ");
            out.push_str(&truncate_message(text));
        }
    }

    cap_total(out, max_chars)
}

/// Last [`RECENT_MESSAGE_LIMIT`] user/assistant texts, chronological.
fn recent_messages(messages: &[Message]) -> Vec<(&'static str, &str)> {
    let mut recent: Vec<(&'static str, &str)> = messages
        .iter()
        .rev()
        .filter_map(|message| match message {
            Message::User { text, .. } => Some(("user", text.as_str())),
            Message::Assistant { text, .. } => Some(("assistant", text.as_str())),
            _ => None,
        })
        .take(RECENT_MESSAGE_LIMIT)
        .collect();
    recent.reverse();
    recent
}

fn truncate_message(text: &str) -> String {
    if text.chars().count() <= PER_MESSAGE_CHAR_LIMIT {
        return text.to_owned();
    }
    let mut out: String = text.chars().take(PER_MESSAGE_CHAR_LIMIT).collect();
    out.push('…');
    out
}

fn cap_total(text: String, max_chars: usize) -> String {
    if max_chars == 0 || text.chars().count() <= max_chars {
        return if max_chars == 0 { String::new() } else { text };
    }
    let marker_chars = TRUNCATION_MARKER.chars().count();
    if max_chars <= marker_chars {
        return TRUNCATION_MARKER.chars().take(max_chars).collect();
    }
    let keep = max_chars - marker_chars;
    let mut out: String = text.chars().take(keep).collect();
    out.push_str(TRUNCATION_MARKER);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn user(text: &str) -> Message {
        Message::User {
            mode: None,
            id: "u".to_string(),
            text: text.to_string(),
        }
    }

    fn assistant(text: &str) -> Message {
        Message::Assistant {
            id: "a".to_string(),
            text: text.to_string(),
            thought_label: None,
            thought_body: None,
            worked_label: None,
        }
    }

    fn tool_message(verb: &str) -> Message {
        Message::Tool {
            id: "t".to_string(),
            verb: verb.to_string(),
            target: "target".to_string(),
            stat: None,
            detail: None,
            diff: None,
            files: None,
            call_id: None,
            name: None,
            args_json: None,
        }
    }

    #[test]
    fn sections_and_chronological_ordering() {
        let messages = vec![
            user("first question"),
            assistant("first answer"),
            tool_message("shell"),
            user("second question"),
        ];
        let out = build_approval_context(&messages, "ls -la", "shell", 10_000);

        let tool_at = out.find("[tool call]").expect("tool section");
        let command_at = out.find("[command]").expect("command section");
        let recent_at = out.find("[recent conversation]").expect("recent section");
        assert!(tool_at < command_at && command_at < recent_at, "{out}");

        assert!(out.contains("shell"), "tool name rendered: {out}");
        assert!(out.contains("ls -la"), "command rendered: {out}");

        let first_q = out.find("first question").unwrap();
        let first_a = out.find("first answer").unwrap();
        let second_q = out.find("second question").unwrap();
        assert!(first_q < first_a && first_a < second_q, "{out}");
        assert!(out.contains("user: first question"));
        assert!(out.contains("assistant: first answer"));

        assert!(
            !out.contains("target"),
            "tool messages must be excluded from the conversation: {out}"
        );
    }

    #[test]
    fn empty_history_still_renders_sections() {
        let out = build_approval_context(&[], "id", "shell", 10_000);
        assert!(out.contains("[tool call]\nshell"), "{out}");
        assert!(out.contains("[command]\nid"), "{out}");
        assert!(out.contains("(no recent conversation)"), "{out}");
    }

    #[test]
    fn total_cap_tail_truncates_with_marker() {
        let long = "x".repeat(5_000);
        let messages = vec![user(&long)];
        let out = build_approval_context(&messages, &long, "shell", 120);
        assert_eq!(out.chars().count(), 120);
        assert!(out.ends_with("[truncated]"), "{out}");
        assert!(out.starts_with("[tool call]"), "{out}");
    }

    #[test]
    fn per_message_truncation_at_500_chars() {
        let long = "a".repeat(600);
        let messages = vec![user(&long)];
        let out = build_approval_context(&messages, "ls", "shell", 10_000);
        assert!(out.contains(&"a".repeat(500)), "500 chars kept: {out}");
        assert!(!out.contains(&"a".repeat(501)), "501st char cut: {out}");
        assert!(out.contains('…'));
    }

    #[test]
    fn only_last_ten_messages_are_included_chronologically() {
        let messages: Vec<Message> = (0..12).map(|i| user(&format!("msg-{i:02}"))).collect();
        let out = build_approval_context(&messages, "ls", "shell", 10_000);
        assert!(!out.contains("msg-00"), "{out}");
        assert!(!out.contains("msg-01"), "{out}");
        assert!(out.contains("msg-02") && out.contains("msg-11"), "{out}");
        assert!(out.find("msg-02").unwrap() < out.find("msg-11").unwrap());
    }

    #[test]
    fn zero_and_tiny_caps_never_exceed_max_chars() {
        let messages = vec![user("hello")];
        assert_eq!(build_approval_context(&messages, "ls", "shell", 0), "");
        for max in [1usize, 5, 12, 13, 30] {
            let out = build_approval_context(&messages, "ls", "shell", max);
            assert!(
                out.chars().count() <= max,
                "max {max}: got {} chars: {out:?}",
                out.chars().count()
            );
        }
    }

    #[test]
    fn unicode_truncation_is_char_based_and_safe() {
        let messages = vec![user(&"é".repeat(600)), assistant("héllo 🌍")];
        let out = build_approval_context(&messages, "ls", "shell", 10_000);
        assert!(out.contains(&"é".repeat(500)));
        assert!(!out.contains(&"é".repeat(501)));
        assert!(out.contains("héllo 🌍"));

        let capped = build_approval_context(&messages, "ls", "shell", 77);
        assert_eq!(capped.chars().count(), 77);
        assert!(capped.ends_with("[truncated]"));
    }
}
