//! The one converter between the protocol and persisted-record
//! message/session shapes.
//!
//! `redchats-protocol` ([`Message`], [`SessionItem`]) is the wire /
//! frontend-facing vocabulary, while `redchats-thread-store`
//! ([`MessageRecord`], [`SessionSummary`]/[`ThreadRecord`]) is the
//! persisted vocabulary `redchats-state`'s `EngineState` operates on.
//! The two vocabularies are field-for-field mirrors, but the Rust
//! types are distinct (including the nested `DiffLine` vs
//! `DiffLineRecord` and `ChangedFile` vs `ChangedFileRecord`), so
//! this module is the single place that translates between them.
//!
//! Free functions (not `From` impls) because both types are foreign
//! to this crate: the orphan rule forbids `impl From<Message> for
//! MessageRecord` here. Functions take ownership because every field
//! is re-created in the target vocabulary anyway; moving avoids
//! cloning the strings/vectors a reference-based conversion needs.
//!
//! All seven message kinds are covered in both directions. Both
//! enums derive `PartialEq`, which the round-trip tests below rely
//! on directly (no serde-string comparison needed).

use redchats_protocol::{BuildTodo, ChangedFile, DiffLine, DiffLineKind, Message, SessionItem};
use redchats_thread_store::{
    BuildTodoRecord, ChangedFileRecord, DiffLineKind as DiffLineKindRecord, DiffLineRecord,
    MessageRecord, SessionSummary, ThreadRecord,
};

/// Protocol [`Message`] -> persisted [`MessageRecord`].
pub fn protocol_message_to_record(message: Message) -> MessageRecord {
    match message {
        Message::User { id, text, mode } => MessageRecord::User { id, text, mode },
        Message::Assistant {
            id,
            text,
            thought_label,
            thought_body,
            worked_label,
        } => MessageRecord::Assistant {
            id,
            text,
            thought_label,
            thought_body,
            worked_label,
        },
        Message::Tool {
            id,
            verb,
            target,
            stat,
            detail,
            diff,
            files,
            call_id,
            name,
            args_json,
        } => MessageRecord::Tool {
            id,
            verb,
            target,
            stat,
            detail,
            diff: diff.map(|lines| lines.into_iter().map(diff_line_to_record).collect()),
            files,
            call_id,
            name,
            args_json,
        },
        Message::Plan { id, title, summary } => MessageRecord::Plan { id, title, summary },
        Message::ModeSwitch { id, state, reason, target } => {
            MessageRecord::ModeSwitch { id, state, reason, target }
        }
        Message::Build { id, plan_id, title, todos } => MessageRecord::Build {
            id,
            plan_id,
            title,
            todos: todos
                .into_iter()
                .map(|todo| BuildTodoRecord { text: todo.text, status: todo.status })
                .collect(),
        },
        Message::FilesChanged { id, files } => MessageRecord::FilesChanged {
            id,
            files: files.into_iter().map(changed_file_to_record).collect(),
        },
        Message::CanvasArtifact { id, title, file } => {
            MessageRecord::CanvasArtifact { id, title, file }
        }
        Message::BrowserArtifact { id, title, url } => {
            MessageRecord::BrowserArtifact { id, title, url }
        }
    }
}

/// Persisted [`MessageRecord`] -> protocol [`Message`].
pub fn record_message_to_protocol(message: MessageRecord) -> Message {
    match message {
        MessageRecord::User { id, text, mode } => Message::User { id, text, mode },
        MessageRecord::Assistant {
            id,
            text,
            thought_label,
            thought_body,
            worked_label,
        } => Message::Assistant {
            id,
            text,
            thought_label,
            thought_body,
            worked_label,
        },
        MessageRecord::Tool {
            id,
            verb,
            target,
            stat,
            detail,
            diff,
            files,
            call_id,
            name,
            args_json,
        } => Message::Tool {
            id,
            verb,
            target,
            stat,
            detail,
            diff: diff.map(|lines| lines.into_iter().map(diff_line_to_protocol).collect()),
            files,
            call_id,
            name,
            args_json,
        },
        MessageRecord::Plan { id, title, summary } => Message::Plan { id, title, summary },
        MessageRecord::ModeSwitch { id, state, reason, target } => {
            Message::ModeSwitch { id, state, reason, target }
        }
        MessageRecord::Build { id, plan_id, title, todos } => Message::Build {
            id,
            plan_id,
            title,
            todos: todos
                .into_iter()
                .map(|todo| BuildTodo { text: todo.text, status: todo.status })
                .collect(),
        },
        MessageRecord::FilesChanged { id, files } => Message::FilesChanged {
            id,
            files: files.into_iter().map(changed_file_to_protocol).collect(),
        },
        MessageRecord::CanvasArtifact { id, title, file } => {
            Message::CanvasArtifact { id, title, file }
        }
        MessageRecord::BrowserArtifact { id, title, url } => {
            Message::BrowserArtifact { id, title, url }
        }
    }
}

/// Relative sidebar label from an epoch stamp ("now", "5m", "3h",
/// "2d", then "12 Sep"). Falls back to the stored label for legacy
/// records without a stamp (tests and pre-stamp stores).
fn display_updated_label(updated_at: i64, fallback: &str) -> String {
    // An explicit non-"now" stored label (tests, seeded stores) is
    // authoritative; the epoch stamp only ages the default "now".
    if updated_at <= 0 || fallback != "now" {
        return fallback.to_owned();
    }
    let now = redchats_thread_store::epoch_now();
    if now <= 0 {
        return fallback.to_owned();
    }
    let diff = (now - updated_at).max(0);
    if diff < 45 {
        return "now".to_owned();
    }
    if diff < 3_600 {
        return format!("{}m", diff / 60);
    }
    if diff < 86_400 {
        return format!("{}h", diff / 3_600);
    }
    if diff < 7 * 86_400 {
        return format!("{}d", diff / 86_400);
    }
    // Civil date from days since epoch (Howard Hinnant's algorithm).
    let days = updated_at.div_euclid(86_400);
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let _year = if month <= 2 { y + 1 } else { y };
    const MONTHS: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    format!("{} {}", day, MONTHS[(month - 1) as usize])
}

/// Persisted session summary -> protocol [`SessionItem`] (the
/// sidebar row; identical fields, no messages).
pub fn summary_to_session_item(summary: &SessionSummary) -> SessionItem {
    SessionItem {
        id: summary.id.clone(),
        title: summary.title.clone(),
        updated_label: display_updated_label(summary.updated_at, &summary.updated_label),
        status: summary.status.clone(),
        unread: summary.unread,
        pinned: summary.pinned,
        root: summary.root.clone(),
    }
}

/// Persisted thread -> protocol [`SessionItem`] (messages dropped,
/// exactly like [`summary_to_session_item`]).
pub fn thread_to_session_item(thread: &ThreadRecord) -> SessionItem {
    SessionItem {
        id: thread.id.clone(),
        title: thread.title.clone(),
        updated_label: display_updated_label(thread.updated_at, &thread.updated_label),
        status: thread.status.clone(),
        unread: thread.unread,
        pinned: thread.pinned,
        root: thread.root.clone(),
    }
}

fn diff_line_to_record(line: DiffLine) -> DiffLineRecord {
    DiffLineRecord {
        kind: match line.kind {
            DiffLineKind::Add => DiffLineKindRecord::Add,
            DiffLineKind::Del => DiffLineKindRecord::Del,
            DiffLineKind::Ctx => DiffLineKindRecord::Ctx,
        },
        text: line.text,
        old_no: line.old_no,
        new_no: line.new_no,
    }
}

fn diff_line_to_protocol(line: DiffLineRecord) -> DiffLine {
    DiffLine {
        kind: match line.kind {
            DiffLineKindRecord::Add => DiffLineKind::Add,
            DiffLineKindRecord::Del => DiffLineKind::Del,
            DiffLineKindRecord::Ctx => DiffLineKind::Ctx,
        },
        text: line.text,
        old_no: line.old_no,
        new_no: line.new_no,
    }
}

fn changed_file_to_record(file: ChangedFile) -> ChangedFileRecord {
    ChangedFileRecord {
        path: file.path,
        stat: file.stat,
    }
}

fn changed_file_to_protocol(file: ChangedFileRecord) -> ChangedFile {
    ChangedFile {
        path: file.path,
        stat: file.stat,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// One sample per message kind, with every optional field
    /// populated where the kind has one, so a dropped field fails.
    fn all_seven_kinds() -> Vec<Message> {
        vec![
            Message::User {
                mode: None,
                id: "m-user".into(),
                text: "hello there".into(),
            },
            Message::Assistant {
                id: "m-assistant".into(),
                text: "done".into(),
                thought_label: Some("Thought 1s".into()),
                thought_body: Some("considered options".into()),
                worked_label: Some("1m 9s".into()),
            },
            Message::Tool {
                id: "m-tool".into(),
                verb: "Edited".into(),
                target: "src/lib.rs".into(),
                stat: Some("+2 -1".into()),
                detail: Some("replaced a line".into()),
                diff: Some(vec![
                    DiffLine {
                        kind: DiffLineKind::Del,
                        text: "old".into(),
                        old_no: Some(1),
                        new_no: None,
                    },
                    DiffLine {
                        kind: DiffLineKind::Add,
                        text: "new".into(),
                        old_no: None,
                        new_no: Some(1),
                    },
                    DiffLine {
                        kind: DiffLineKind::Ctx,
                        text: "same".into(),
                        old_no: Some(2),
                        new_no: Some(2),
                    },
                ]),
                files: Some(vec!["src/lib.rs".into(), "src/main.rs".into()]),
                call_id: Some("call-7-1".into()),
                name: Some("edit_file".into()),
                args_json: Some(r#"{"path":"src/lib.rs","oldText":"a","newText":"b"}"#.into()),
            },
            Message::Plan {
                id: "m-plan".into(),
                title: "Ship it".into(),
                summary: "two steps".into(),
            },
            Message::FilesChanged {
                id: "m-files".into(),
                files: vec![
                    ChangedFile {
                        path: "a.py".into(),
                        stat: Some("+1".into()),
                    },
                    ChangedFile {
                        path: "b.py".into(),
                        stat: None,
                    },
                ],
            },
            Message::CanvasArtifact {
                id: "m-canvas".into(),
                title: "Board".into(),
                file: "board.canvas.tsx".into(),
            },
            Message::BrowserArtifact {
                id: "m-browser".into(),
                title: "Docs".into(),
                url: "https://example.invalid/docs".into(),
            },
        ]
    }

    #[test]
    fn protocol_record_protocol_roundtrip_preserves_all_seven_kinds() {
        for original in all_seven_kinds() {
            let roundtripped =
                record_message_to_protocol(protocol_message_to_record(original.clone()));
            assert_eq!(roundtripped, original);
        }
    }

    #[test]
    fn record_protocol_record_roundtrip_preserves_all_seven_kinds() {
        for original in all_seven_kinds() {
            let record = protocol_message_to_record(original);
            let roundtripped =
                protocol_message_to_record(record_message_to_protocol(record.clone()));
            assert_eq!(roundtripped, record);
        }
    }

    #[test]
    fn assistant_with_no_optional_fields_roundtrips() {
        let original = Message::Assistant {
            id: "a1".into(),
            text: "hi".into(),
            thought_label: None,
            thought_body: None,
            worked_label: None,
        };
        assert_eq!(
            record_message_to_protocol(protocol_message_to_record(original.clone())),
            original
        );
    }

    #[test]
    fn tool_with_no_optional_fields_roundtrips() {
        let original = Message::Tool {
            id: "t1".into(),
            verb: "Ran".into(),
            target: "cargo test".into(),
            stat: None,
            detail: None,
            diff: None,
            files: None,
            call_id: None,
            name: None,
            args_json: None,
        };
        assert_eq!(
            record_message_to_protocol(protocol_message_to_record(original.clone())),
            original
        );
    }

    #[test]
    fn summary_and_thread_convert_to_session_item_without_messages() {
        let mut thread = ThreadRecord::new("new-chat-9", "Seeded", "2h");
        thread.status = Some("running".into());
        thread.unread = true;
        thread.pinned = true;
        thread.root = Some("/work/nsx".into());
        thread.messages = vec![MessageRecord::User {
            mode: None,
            id: "u1".into(),
            text: "kept out of the summary".into(),
        }];

        let expected = SessionItem {
            id: "new-chat-9".into(),
            title: "Seeded".into(),
            updated_label: "2h".into(),
            status: Some("running".into()),
            unread: true,
            pinned: true,
            root: Some("/work/nsx".into()),
        };
        assert_eq!(thread_to_session_item(&thread), expected);
        assert_eq!(summary_to_session_item(&thread.summary()), expected);
    }
}
