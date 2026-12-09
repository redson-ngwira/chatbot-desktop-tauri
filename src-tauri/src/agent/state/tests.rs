// Unit tests for `super` (moved verbatim from the inline `#[cfg(test)]` module).
    use super::*;

    fn temp_store(tag: &str) -> PathBuf {
        static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        std::env::temp_dir().join(format!(
            "redchats-agent-state-{tag}-{}-{n}.json",
            std::process::id()
        ))
    }

    #[test]
    fn persist_roundtrip_reloads_sessions() {
        let path = temp_store("roundtrip");
        let _ = std::fs::remove_file(&path);

        let created_id = {
            let state = AgentState::with_store_path(path.clone());
            let session = {
                let mut sessions = state.lock_sessions().unwrap();
                sessions.create("Roundtrip chat", "now", None)
            };
            state.persist().unwrap();
            session.id
        };

        let reloaded = AgentState::with_store_path(path.clone());
        let listed = reloaded.lock_sessions().unwrap().list();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].id, created_id);
        assert_eq!(listed[0].title, "Roundtrip chat");

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn with_store_path_missing_file_starts_empty_and_persist_creates_it() {
        let path = temp_store("missing");
        let _ = std::fs::remove_file(&path);

        let state = AgentState::with_store_path(path.clone());
        assert!(state.lock_sessions().unwrap().list().is_empty());
        state.persist().unwrap();
        assert!(path.exists());

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn grants_persist_dedupe_and_corrupt_file_loads_empty() {
        // Isolated subdir so the derived grants.json stays test-local.
        static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-agent-grants-{}-{}",
            std::process::id(),
            N.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("mkdir");
        let store = dir.join("store.json");
        let grants_path = dir.join("grants.json");
        std::fs::write(&grants_path, "{corrupt").expect("write corrupt grants");

        let state = AgentState::with_store_path(store.clone());
        assert!(state.lock_grants().unwrap().is_empty(), "corrupt -> empty");
        let grant = GrantRecord {
            kind: "edit".to_owned(),
            path: Some("src/a.ts".to_owned()),
            program: None,
            args_prefix: Vec::new(),
        };
        state.record_grant(grant.clone());
        state.record_grant(grant);
        assert_eq!(state.lock_grants().unwrap().len(), 1, "deduped");
        let text = std::fs::read_to_string(&grants_path).expect("grants written");
        assert!(text.contains("src/a.ts"), "{text}");

        let reloaded = AgentState::with_store_path(store);
        assert_eq!(reloaded.lock_grants().unwrap().len(), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn with_store_path_exposes_the_path() {
        // Env-backed `new()` is covered via `from_store_path` above;
        // mutating the process env here would race other tests.
        let state = AgentState::with_store_path(temp_store("unused"));
        assert!(state.store_path().is_some());
    }

    fn run_record(seq: u64) -> RunRecord {
        RunRecord {
            account: "acct".into(),
            root: "/tmp".into(),
            mode: AgentMode::Build,
            permissions: Permissions::default(),
            seq,
        }
    }

    fn ticket_record(run_id: &str, seq: u64) -> TicketRecord {
        TicketRecord {
            call_id: format!("call-{seq}"),
            tool: "read_file".into(),
            arguments_json: "{}".into(),
            run_id: run_id.into(),
            kind: ToolKind::Read,
            requirement: Requirement::Automatic,
            consumed: false,
            executing: false,
            seq,
        }
    }

    #[test]
    fn cancellation_flags_are_live_then_cleared() {
        let state = AgentState::with_store_path(temp_store("cancel"));
        assert!(!state.cancel_turn("s1").unwrap(), "no turn -> no-op");
        let flag = state.begin_cancellation("s1").unwrap();
        assert!(!flag.load(std::sync::atomic::Ordering::SeqCst));
        assert!(state.cancel_turn("s1").unwrap());
        assert!(flag.load(std::sync::atomic::Ordering::SeqCst));
        assert!(state.cancel_turn("s1").unwrap(), "repeat cancel is harmless");
        assert!(!state.cancel_turn("other").unwrap(), "other sessions unaffected");

        // A new turn installs a fresh flag: a stale cancel cannot
        // leak into it.
        let fresh = state.begin_cancellation("s1").unwrap();
        assert!(!fresh.load(std::sync::atomic::Ordering::SeqCst));
        state.end_cancellation("s1");
        assert!(!state.cancel_turn("s1").unwrap(), "settled turn is gone");
        assert!(!fresh.load(std::sync::atomic::Ordering::SeqCst));
    }

    #[test]
    fn with_data_dir_defaults_to_agent_subdir_unless_env_set() {
        static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-agent-data-{}-{}",
            std::process::id(),
            N.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
        ));
        let state = AgentState::with_data_dir(dir.clone());
        let env_path = |name: &str| {
            std::env::var(name)
                .ok()
                .map(|value| value.trim().to_owned())
                .filter(|value| !value.is_empty())
        };
        match env_path("REDCHATS_AGENT_STORE") {
            Some(value) => assert_eq!(state.store_path(), Some(Path::new(&value))),
            None => assert_eq!(
                state.store_path(),
                Some(dir.join("agent/threads.json").as_path())
            ),
        }
        match env_path("REDCHATS_AGENT_GRANTS") {
            Some(value) => assert_eq!(state.grants_path(), Some(Path::new(&value))),
            None => assert_eq!(
                state.grants_path(),
                Some(dir.join("agent/grants.json").as_path())
            ),
        }
    }

    #[test]
    fn active_run_id_is_highest_seq_or_none() {
        let state = AgentState::with_store_path(temp_store("active"));
        assert_eq!(active_run_id(&state).unwrap(), None);
        let mut runs = state.lock_runs().unwrap();
        runs.insert("run-1".into(), run_record(1));
        runs.insert("run-3".into(), run_record(3));
        runs.insert("run-2".into(), run_record(2));
        drop(runs);
        assert_eq!(active_run_id(&state).unwrap().as_deref(), Some("run-3"));
    }

    #[test]
    fn end_run_removes_only_that_run_and_its_tickets() {
        let state = AgentState::with_store_path(temp_store("endrun"));
        state.lock_runs().unwrap().insert("run-1".into(), run_record(1));
        state.lock_runs().unwrap().insert("run-2".into(), run_record(2));
        let mut tickets = state.lock_tickets().unwrap();
        tickets.insert("ticket-1".into(), ticket_record("run-1", 1));
        tickets.insert("ticket-2".into(), ticket_record("run-1", 2));
        tickets.insert("ticket-3".into(), ticket_record("run-2", 3));
        drop(tickets);

        end_run(&state, "run-1").unwrap();
        assert!(!state.lock_runs().unwrap().contains_key("run-1"));
        assert!(state.lock_runs().unwrap().contains_key("run-2"));
        let tickets = state.lock_tickets().unwrap();
        assert_eq!(tickets.len(), 1);
        assert!(tickets.contains_key("ticket-3"));
    }
