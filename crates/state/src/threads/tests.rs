// Unit tests for `super` (moved verbatim from the inline `#[cfg(test)]` module).
    use super::*;

    fn user(text: &str) -> MessageRecord {
        MessageRecord::User {
            mode: None,
            id: format!("u-{text}"),
            text: text.to_owned(),
        }
    }

    #[test]
    fn create_is_newest_first_with_sequential_ids_and_defaults() {
        let mut state = EngineState::new();
        let alpha = state.create_session("Alpha", None);
        let beta = state.create_session("Beta", None);

        assert_eq!(alpha.id, "new-chat-1");
        assert_eq!(beta.id, "new-chat-2");
        assert_eq!(beta.updated_label, "now");
        assert_eq!(beta.status.as_deref(), Some("done"));
        assert!(!beta.unread && !beta.pinned);
        assert!(beta.messages.is_empty());

        let sessions = state.list_sessions();
        assert_eq!(
            sessions
                .iter()
                .map(|s| s.title.as_str())
                .collect::<Vec<_>>(),
            ["Beta", "Alpha"]
        );
        assert_eq!(state.len(), 2);
        assert!(!state.is_empty());
    }

    #[test]
    fn create_trims_title_blank_falls_back_and_with_id_bumps_counter() {
        let mut state = EngineState::new();
        assert_eq!(state.create_session("  ", None).title, "New chat");
        assert_eq!(state.create_session("  Spaced  ", None).title, "Spaced");

        // A caller-supplied new-chat-N id must not collide later.
        state.create_session_with_id("new-chat-99", "Seeded", None);
        let next = state.create_session("Next", None);
        assert_eq!(next.id, "new-chat-100");
        assert_eq!(state.list_sessions()[0].id, "new-chat-100");
    }

    #[test]
    fn rename_ignores_blank_and_trims() {
        let mut state = EngineState::new();
        let session = state.create_session("Draft", None);
        assert!(!state.rename(&session.id, "   "));
        assert_eq!(state.get(&session.id).unwrap().title, "Draft");
        assert!(state.rename(&session.id, "  Final  "));
        assert_eq!(state.get(&session.id).unwrap().title, "Final");
        assert!(!state.rename("missing", "Nope"));
        // The mock's rename does not touch updatedLabel.
        assert_eq!(state.get(&session.id).unwrap().updated_label, "now");
    }

    #[test]
    fn append_sets_updated_label_and_unknown_session_is_false() {
        let mut state = EngineState::new();
        let session = state.create_session("Chat", None);
        assert!(state.append_message(&session.id, user("hello"), "5m"));
        let stored = state.get(&session.id).unwrap();
        assert_eq!(stored.updated_label, "5m");
        assert_eq!(stored.messages, vec![user("hello")]);
        assert_eq!(state.messages(&session.id), vec![user("hello")]);

        assert!(!state.append_message("missing", user("lost"), "now"));
        assert!(state.messages("missing").is_empty());
    }

    #[test]
    fn fork_copies_messages_title_and_inserts_first() {
        let mut state = EngineState::new();
        let source = state.create_session("Design doc", Some("/work/nsx"));
        state.append_message(&source.id, user("one"), "now");
        state.append_message(&source.id, user("two"), "now");
        state.set_pinned(&source.id, true);

        let forked = state.fork(&source.id).unwrap();
        // Shared counter: one create consumed 1, so the fork is fork-2.
        assert_eq!(forked.id, "fork-2");
        assert_eq!(forked.title, "Copy of Design doc");
        assert_eq!(forked.status.as_deref(), Some("done"));
        assert_eq!(forked.root.as_deref(), Some("/work/nsx")); // fork inherits the root
        assert!(!forked.pinned && !forked.unread);
        assert_eq!(forked.messages, state.messages(&source.id));

        assert_eq!(state.list_sessions()[0].id, forked.id);
        // Deep copy: appending to the fork leaves the source untouched.
        state.append_message(&forked.id, user("three"), "now");
        assert_eq!(state.messages(&source.id).len(), 2);
        assert_eq!(state.messages(&forked.id).len(), 3);

        assert_eq!(state.fork("missing"), None);
    }

    #[test]
    fn archive_removes_session_and_messages() {
        let mut state = EngineState::new();
        let keep = state.create_session("Keep", None);
        let gone = state.create_session("Gone", None);
        state.append_message(&gone.id, user("bye"), "now");

        assert!(state.archive(&gone.id));
        assert!(state.get(&gone.id).is_none());
        assert!(state.messages(&gone.id).is_empty());
        assert_eq!(
            state
                .list_sessions()
                .iter()
                .map(|s| s.id.as_str())
                .collect::<Vec<_>>(),
            [keep.id.as_str()]
        );
        assert!(!state.archive(&gone.id));
    }

    #[test]
    fn pin_and_unread_toggle() {
        let mut state = EngineState::new();
        let session = state.create_session("Chat", None);
        assert!(state.set_pinned(&session.id, true));
        assert!(state.set_unread(&session.id, true));
        let summary = &state.list_sessions()[0];
        assert!(summary.pinned && summary.unread);

        assert!(state.set_pinned(&session.id, false));
        assert!(state.set_unread(&session.id, false));
        let summary = &state.list_sessions()[0];
        assert!(!summary.pinned && !summary.unread);
        assert!(!state.set_pinned("missing", true));
        assert!(!state.set_unread("missing", true));
    }

    #[test]
    fn from_store_continues_counter_and_roundtrips_threads() {
        let mut seeded = ThreadRecord::new("new-chat-7", "Seeded", "2h");
        seeded.messages = vec![user("old")];
        let file = ThreadStoreFile {
            version: redchats_thread_store::STORE_VERSION,
            threads: vec![seeded],
        };

        let mut state = EngineState::from_thread_store(file.clone());
        assert_eq!(state.create_session("Fresh", None).id, "new-chat-8");
        assert_eq!(state.messages("new-chat-7"), vec![user("old")]);

        let saved = state.to_thread_store_file();
        assert_eq!(saved.version, redchats_thread_store::STORE_VERSION);
        assert_eq!(saved.threads[1].id, "new-chat-7");
        assert_eq!(
            EngineState::from_thread_store(saved.clone()).to_thread_store_file(),
            saved
        );
        assert_eq!(state.into_thread_store(), saved);
    }

    #[test]
    fn set_status_overwrites_and_running_settles_to_done_on_load() {
        let mut state = EngineState::new();
        let session = state.create_session("Chat", None);
        assert!(state.set_status(&session.id, "running"));
        assert_eq!(
            state.list_sessions()[0].status.as_deref(),
            Some("running")
        );
        assert!(state.set_status(&session.id, "waiting"));
        assert_eq!(
            state.list_sessions()[0].status.as_deref(),
            Some("waiting")
        );
        assert!(!state.set_status("missing", "running"));
        // A persisted "running" is a crash survivor: load settles it.
        assert!(state.set_status(&session.id, "running"));
        let reloaded = EngineState::from_thread_store(state.to_thread_store_file());
        assert_eq!(
            reloaded.list_sessions()[0].status.as_deref(),
            Some("done")
        );
    }

    #[test]
    fn create_stores_root_blank_root_is_rootless_and_summaries_carry_it() {
        let mut state = EngineState::new();
        let bound = state.create_session("Bound", Some("  /work/cke  "));
        let blank = state.create_session("Blank", Some("   "));
        assert_eq!(bound.root.as_deref(), Some("/work/cke"));
        assert_eq!(blank.root, None);
        let summaries = state.list_sessions();
        assert_eq!(summaries[0].root, None);
        assert_eq!(summaries[1].root.as_deref(), Some("/work/cke"));
    }

    #[test]
    fn bind_root_if_absent_binds_once() {
        let mut state = EngineState::new();
        let session = state.create_session("Chat", None);
        assert!(state.bind_root_if_absent(&session.id, "/work/a"));
        assert!(!state.bind_root_if_absent(&session.id, "/work/b"));
        assert_eq!(
            state.get(&session.id).unwrap().root.as_deref(),
            Some("/work/a")
        );
        assert!(!state.bind_root_if_absent("missing", "/work/b"));
        assert!(!state.bind_root_if_absent(&session.id, "   "));
        // set_root overwrites explicitly.
        assert!(state.set_root(&session.id, "/work/b"));
        assert_eq!(
            state.get(&session.id).unwrap().root.as_deref(),
            Some("/work/b")
        );
        assert!(!state.set_root("missing", "/work/b"));
    }

    #[test]
    fn first_user_message_derives_title_only_from_default() {
        let mut state = EngineState::new();
        let fresh = state.create_session("", None);
        assert_eq!(fresh.title, "New chat");
        assert!(state.append_message(&fresh.id, user("  fix   the\n  pytest imports  "), "now"));
        assert_eq!(state.get(&fresh.id).unwrap().title, "fix the pytest imports");
        // A second user message never re-derives.
        assert!(state.append_message(&fresh.id, user("something else entirely"), "now"));
        assert_eq!(state.get(&fresh.id).unwrap().title, "fix the pytest imports");

        // An explicit title is untouched by user messages.
        let named = state.create_session("My work", None);
        assert!(state.append_message(&named.id, user("hello there"), "now"));
        assert_eq!(state.get(&named.id).unwrap().title, "My work");

        // Long first messages truncate to 48 chars plus an ellipsis.
        let long = state.create_session("New chat", None);
        let text = "x".repeat(60);
        assert!(state.append_message(&long.id, user(&text), "now"));
        let title = &state.get(&long.id).unwrap().title;
        assert_eq!(title.chars().count(), 49);
        assert!(title.ends_with('…'), "{title}");
    }
