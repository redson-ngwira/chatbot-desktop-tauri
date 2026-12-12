// Unit tests for `super`: chain decisions (`should_chain` /
// `advance_after_turn`) plus a below-the-Tauri-seam chaining run over
// `run_turn_inner` with a stub model client, mirroring
// `turns/tests.rs`. The async `agent_send_message` loop itself needs
// a Tauri `AppHandle` and is not driven here.
use super::*;
use crate::agent::sessions;
use crate::agent::turns::run_turn_inner;
use redchats_agent_core::client::{ModelClient, ModelReply, ToolCallReq};
use redchats_protocol::Message;
use redchats_tools::ToolSpec;
use std::path::PathBuf;

struct StubClient {
    reply: ModelReply,
}

impl ModelClient for StubClient {
    fn complete(
        &mut self,
        _history: &[Message],
        _tools: &[ToolSpec],
    ) -> Result<ModelReply, String> {
        Ok(self.reply.clone())
    }
}

fn temp_dir(tag: &str) -> PathBuf {
    static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!(
        "redchats-agent-queue-{tag}-{}-{n}",
        std::process::id()
    ));
    std::fs::create_dir_all(&dir).expect("create temp cwd");
    dir
}

fn temp_state(tag: &str) -> (AgentState, PathBuf) {
    let path = std::env::temp_dir().join(format!(
        "redchats-agent-queue-{tag}-{}.json",
        std::process::id()
    ));
    let _ = std::fs::remove_file(&path);
    (AgentState::with_store_path(path.clone()), path)
}

#[test]
fn dequeue_removes_by_index_and_refuses_out_of_range() {
    let (state, store) = temp_state("dequeue");
    state.queue_message("s1", "one").unwrap();
    state.queue_message("s1", "two").unwrap();
    state.queue_message("s1", "three").unwrap();

    assert_eq!(
        state.remove_queued_at("s1", 1).unwrap(),
        ["one", "three"],
        "middle removal keeps FIFO order of the rest"
    );
    assert!(
        state.remove_queued_at("s1", 2).is_err(),
        "index past the end refuses"
    );
    assert!(state.remove_queued_at("s1", 99).is_err());
    assert_eq!(
        state.peek_queue("s1").unwrap(),
        ["one", "three"],
        "refusals remove nothing"
    );
    assert!(
        state.remove_queued_at("missing", 0).is_err(),
        "unknown session refuses"
    );

    // The command-level inner requires a real session (ensure_session_exists).
    let real_id = {
        let mut sessions = state.lock_sessions().unwrap();
        sessions.create("Queue chat", "now", None).id
    };
    state.queue_message(&real_id, "alpha").unwrap();
    state.queue_message(&real_id, "beta").unwrap();
    assert_eq!(dequeue_queued_inner(&state, &real_id, 0).unwrap(), ["beta"]);
    assert!(dequeue_queued_inner(&state, "no-such-session", 0).is_err());

    let _ = std::fs::remove_file(&store);
}

#[test]
fn should_chain_matches_documented_statuses() {
    assert!(should_chain("completed"));
    assert!(should_chain("max_steps"));
    assert!(should_chain("cancelled"));
    assert!(!should_chain("error"));
    assert!(!should_chain("needs_approval"));
    assert!(!should_chain(""));
}

#[test]
fn advance_pops_only_for_chainable_status_under_cap() {
    let (state, store) = temp_state("advance");
    state.queue_message("s1", "first").unwrap();
    state.queue_message("s1", "second").unwrap();

    // Non-chainable statuses never consume the queue.
    assert_eq!(advance_after_turn(&state, "s1", "error", 0).unwrap(), None);
    assert_eq!(
        advance_after_turn(&state, "s1", "needs_approval", 0).unwrap(),
        None
    );
    assert_eq!(state.queued_count("s1").unwrap(), 2);

    // At the chain cap the remainder stays queued unconsumed.
    assert_eq!(
        advance_after_turn(&state, "s1", "completed", MAX_CHAINED_TURNS).unwrap(),
        None
    );
    assert_eq!(state.queued_count("s1").unwrap(), 2);

    // Chainable + under cap pops FIFO, one at a time.
    assert_eq!(
        advance_after_turn(&state, "s1", "completed", 0).unwrap(),
        Some("first".to_owned())
    );
    assert_eq!(
        advance_after_turn(&state, "s1", "max_steps", 1).unwrap(),
        Some("second".to_owned())
    );
    assert_eq!(
        advance_after_turn(&state, "s1", "cancelled", 2).unwrap(),
        None,
        "empty queue stops the chain"
    );

    let _ = std::fs::remove_file(&store);
}

#[test]
fn queued_followups_chain_after_completion_in_order() {
    let cwd = temp_dir("chained");
    let (state, store) = temp_state("chained");
    let session = sessions::create_inner(&state, Some("Chat".into()), None).unwrap();
    assert_eq!(
        queue_message_inner(&state, &session.id, "second").unwrap(),
        1
    );
    assert_eq!(
        queue_message_inner(&state, &session.id, "third").unwrap(),
        2
    );

    // Mirror the `agent_send_message` chain loop below the Tauri
    // seam: run a turn, then `advance_after_turn` decides the next.
    let mut next_text = "first".to_owned();
    let mut chained = 0usize;
    let mut last_status: String;
    loop {
        let mut stub = StubClient {
            reply: ModelReply { reasoning: String::new(), text: "stub answer".into(),
                tool_calls: Vec::new(),
            },
        };
        let run = run_turn_inner(
            &state,
            &session.id,
            &next_text,
            "stub-model",
            cwd.to_str().unwrap(),
            &mut stub,
            None,
            None,
        )
        .unwrap();
        last_status = run.result.status.clone();
        match advance_after_turn(&state, &session.id, &last_status, chained).unwrap() {
            Some(queued) => {
                chained += 1;
                next_text = queued;
            }
            None => break,
        }
    }

    assert_eq!(last_status, "completed");
    assert_eq!(chained, 2, "both queued follow-ups ran as chained turns");
    assert_eq!(state.queued_count(&session.id).unwrap(), 0);
    let user_texts: Vec<String> = sessions::messages_inner(&state, &session.id)
        .unwrap()
        .iter()
        .filter_map(|message| match message {
            Message::User { text, .. } => Some(text.clone()),
            _ => None,
        })
        .collect();
    assert_eq!(user_texts, ["first", "second", "third"]);
    assert_eq!(
        sessions::messages_inner(&state, &session.id).unwrap().len(),
        6,
        "three user + three assistant rows"
    );

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&cwd);
}

#[test]
fn needs_approval_turn_does_not_chain_and_leaves_queue() {
    let cwd = temp_dir("no-chain");
    // Isolated store dir: the settings file beside it must not leak
    // into parallel tests sharing /tmp.
    let store_dir = temp_dir("no-chain-store");
    let store = store_dir.join("threads.json");
    let state = AgentState::with_store_path(store.clone());
    // Pin Allowlist run mode: under the Auto-review default the
    // sandboxed `touch` would run without asking (by design), so
    // the needs-approval path under test requires Allowlist.
    let settings_path = store_dir.join("settings.json");
    std::fs::write(&settings_path, r#"{"agents.runMode":"allowlist"}"#).unwrap();
    let session = sessions::create_inner(&state, Some("Chat".into()), None).unwrap();
    queue_message_inner(&state, &session.id, "later").unwrap();

    let mut stub = StubClient {
        reply: ModelReply { reasoning: String::new(), text: String::new(),
            tool_calls: vec![ToolCallReq {
                name: "shell".into(),
                args_json: r#"{"command":"touch marker.txt"}"#.into(),
                id: None,
            }],
        },
    };
    let run = run_turn_inner(
        &state,
        &session.id,
        "make a marker",
        "stub-model",
        cwd.to_str().unwrap(),
        &mut stub,
        None,
        None,
    )
    .unwrap();
    assert_eq!(run.result.status, "needs_approval");
    assert_eq!(
        advance_after_turn(&state, &session.id, &run.result.status, 0).unwrap(),
        None
    );
    assert_eq!(
        queued_messages_inner(&state, &session.id).unwrap(),
        ["later"],
        "the follow-up stays queued for an explicit flush"
    );
    assert!(!cwd.join("marker.txt").exists(), "nothing may execute");

    let _ = std::fs::remove_dir_all(&store_dir);
    let _ = std::fs::remove_dir_all(&cwd);
}
