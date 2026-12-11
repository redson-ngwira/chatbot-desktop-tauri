use super::*;
use redchats_thread_store::MessageRecord;

#[test]
fn create_list_newest_first_with_caller_label() {
    let mut service = SessionService::new();
    let alpha = service.create("Alpha", "5m", Some("/work/alpha"));
    let beta = service.create("Beta", "now", None);

    assert_eq!(alpha.id, "new-chat-1");
    assert_eq!(beta.id, "new-chat-2");
    // The caller-supplied label is what gets stored, not the
    // engine's hardcoded creation label.
    assert_eq!(alpha.updated_label, "5m");
    assert_eq!(beta.updated_label, "now");
    assert_eq!(alpha.status.as_deref(), Some("done"));
    assert_eq!(alpha.root.as_deref(), Some("/work/alpha"));
    assert_eq!(beta.root, None);

    let listed = service.list();
    assert_eq!(
        listed.iter().map(|s| s.title.as_str()).collect::<Vec<_>>(),
        ["Beta", "Alpha"]
    );
    assert_eq!(listed[1].updated_label, "5m");
}

#[test]
fn create_blank_title_falls_back_to_new_chat() {
    let mut service = SessionService::new();
    assert_eq!(service.create("   ", "now", None).title, "New chat");
}

#[test]
fn append_user_and_complete_assistant_build_protocol_messages() {
    let mut service = SessionService::new();
    let session = service.create("Chat", "now", None);

    assert!(service.append_user(&session.id, "hello", "1m"));
    assert!(service.complete_assistant(&session.id, "hi there", Some("Thought briefly"), "1m"));
    assert!(service.complete_assistant(&session.id, "again", None, "2m"));

    assert_eq!(
        service.messages(&session.id),
        vec![
            Message::User {
                mode: None,
                id: "user-1".into(),
                text: "hello".into(),
            },
            Message::Assistant {
                id: "assistant-2".into(),
                text: "hi there".into(),
                thought_label: Some("Thought briefly".into()),
                thought_body: None,
                worked_label: None,
            },
            Message::Assistant {
                id: "assistant-3".into(),
                text: "again".into(),
                thought_label: None,
                thought_body: None,
                worked_label: None,
            },
        ]
    );
    // Appending sets the stored updated label.
    assert_eq!(service.list()[0].updated_label, "2m");
}

#[test]
fn append_to_unknown_thread_is_false_and_consumes_no_id() {
    let mut service = SessionService::new();
    let session = service.create("Chat", "now", None);

    assert!(!service.append_user("missing", "lost", "now"));
    assert!(!service.complete_assistant("missing", "lost", None, "now"));
    assert!(service.messages("missing").is_empty());

    assert!(service.append_user(&session.id, "first", "now"));
    assert_eq!(
        service.messages(&session.id)[0].id(),
        "user-1",
        "failed appends must not burn counter ids"
    );
}

#[test]
fn begin_turn_allocates_monotonic_ids_across_threads() {
    let mut service = SessionService::new();
    let one = service.create("One", "now", None);
    let two = service.create("Two", "now", None);

    let first = service.begin_turn(
        &one.id,
        "model-a",
        ApprovalMode::AutoReview,
        PathBuf::from("/work/one"),
    );
    let second = service.begin_turn(
        &two.id,
        "model-b",
        ApprovalMode::RunEverything,
        PathBuf::from("/work/two"),
    );

    assert_eq!(first.turn_id, 1);
    assert_eq!(second.turn_id, 2);
    assert_eq!(first.thread_id, one.id);
    assert_eq!(first.model, "model-a");
    assert_eq!(first.approval_mode, ApprovalMode::AutoReview);
    assert_eq!(first.cwd, PathBuf::from("/work/one"));
    assert_eq!(second.thread_id, two.id);
    assert_eq!(second.approval_mode, ApprovalMode::RunEverything);
}

#[test]
fn from_engine_continues_message_counter_past_seeded_ids() {
    let mut engine = EngineState::new();
    let seeded = engine.create_session("Seeded", None);
    engine.append_message(
        &seeded.id,
        MessageRecord::User {
            mode: None,
            id: "user-7".into(),
            text: "seeded".into(),
        },
        "now",
    );

    let mut service = SessionService::from_engine(engine);
    assert!(service.append_user(&seeded.id, "fresh", "now"));
    let messages = service.messages(&seeded.id);
    assert_eq!(messages.len(), 2);
    assert_eq!(messages[1].id(), "user-8");
}

#[test]
fn fork_and_archive_delegate_to_the_engine() {
    let mut service = SessionService::new();
    let source = service.create("Design doc", "now", Some("/work/nsx"));
    assert!(service.append_user(&source.id, "one", "now"));

    let forked = service.fork(&source.id).expect("known session forks");
    assert_eq!(forked.title, "Copy of Design doc");
    assert_eq!(forked.root.as_deref(), Some("/work/nsx"));
    assert_eq!(service.messages(&forked.id), service.messages(&source.id));
    assert!(service.fork("missing").is_none());

    assert!(service.archive(&source.id));
    assert!(service.messages(&source.id).is_empty());
    assert!(!service.archive(&source.id));
}

#[test]
fn reserve_then_complete_assistant_uses_reserved_id() {
    let mut service = SessionService::new();
    let session = service.create("Chat", "now", None);

    // Reserve before the user message is appended, mirroring a
    // streaming turn: append_user must not disturb the reservation
    // (it draws its own id from the same counter).
    let reserved = service.reserve_assistant_id();
    assert_eq!(reserved, "assistant-1");
    assert!(service.append_user(&session.id, "hello", "now"));
    assert!(service.complete_assistant(&session.id, "hi there", None, "now"));

    let messages = service.messages(&session.id);
    assert_eq!(messages.len(), 2);
    assert_eq!(messages[0].id(), "user-2");
    assert_eq!(messages[1].id(), reserved);
}

#[test]
fn second_complete_after_reserved_gets_fresh_counter_id() {
    let mut service = SessionService::new();
    let session = service.create("Chat", "now", None);

    let reserved = service.reserve_assistant_id();
    assert!(service.complete_assistant(&session.id, "first", None, "now"));
    assert!(service.complete_assistant(&session.id, "second", None, "now"));

    let messages = service.messages(&session.id);
    assert_eq!(messages[0].id(), reserved);
    // The reservation is consumed exactly once: the next
    // completion mints a fresh id, never reusing the reserved one.
    assert_eq!(messages[1].id(), "assistant-2");
    assert_ne!(messages[1].id(), reserved);
}

#[test]
fn clear_then_complete_assistant_gets_fresh_id() {
    let mut service = SessionService::new();
    let session = service.create("Chat", "now", None);

    let reserved = service.reserve_assistant_id();
    service.clear_reserved_assistant();
    // Clearing again with nothing pending is a no-op.
    service.clear_reserved_assistant();
    assert!(service.complete_assistant(&session.id, "hi", None, "now"));

    let messages = service.messages(&session.id);
    assert_ne!(messages[0].id(), reserved, "cleared id must be burned");
    assert_eq!(messages[0].id(), "assistant-2");
}

#[test]
fn reserve_twice_replaces_and_burns_first_id() {
    let mut service = SessionService::new();
    let session = service.create("Chat", "now", None);

    let first = service.reserve_assistant_id();
    let second = service.reserve_assistant_id();
    assert_eq!(first, "assistant-1");
    assert_eq!(second, "assistant-2");

    assert!(service.complete_assistant(&session.id, "hi", None, "now"));
    assert!(service.complete_assistant(&session.id, "again", None, "now"));

    let messages = service.messages(&session.id);
    // Only the latest reservation is honoured; the replaced id
    // never appears and the counter stays monotonic.
    assert_eq!(messages[0].id(), second);
    assert_eq!(messages[1].id(), "assistant-3");
    assert!(!messages.iter().any(|message| message.id() == first));
}

#[test]
fn root_binding_and_first_message_title() {
    let mut service = SessionService::new();
    let session = service.create("New chat", "now", None);
    assert_eq!(service.session_root(&session.id), None);
    assert!(service.bind_root_if_absent(&session.id, "/work/cke"));
    assert!(!service.bind_root_if_absent(&session.id, "/work/other"));
    assert_eq!(
        service.session_root(&session.id).as_deref(),
        Some("/work/cke")
    );
    assert_eq!(service.list()[0].root.as_deref(), Some("/work/cke"));

    // First user message renames a default-titled session.
    assert!(service.append_user(&session.id, "why is the sidebar flat?", "now"));
    assert_eq!(service.list()[0].title, "why is the sidebar flat?");
    assert!(service.append_user(&session.id, "follow up", "now"));
    assert_eq!(service.list()[0].title, "why is the sidebar flat?");
}
