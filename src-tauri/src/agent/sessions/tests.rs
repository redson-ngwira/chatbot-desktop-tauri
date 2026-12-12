// Unit tests for `super` (moved verbatim from the inline `#[cfg(test)]` module).
use super::*;
use serde_json::json;

fn test_state(tag: &str) -> (AgentState, std::path::PathBuf) {
    static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let path = std::env::temp_dir().join(format!(
        "redchats-agent-sessions-{tag}-{}-{n}.json",
        std::process::id()
    ));
    let _ = std::fs::remove_file(&path);
    (AgentState::with_store_path(path.clone()), path)
}

#[test]
fn create_list_messages_and_unknown_session() {
    let (state, path) = test_state("crud");
    assert_eq!(
        messages_inner(&state, "missing"),
        Err("session not found".into())
    );

    let created = create_inner(&state, None, None).unwrap();
    assert_eq!(created.title, "New chat");
    assert_eq!(created.root, None);
    let named = create_inner(&state, Some("  Alpha  ".into()), None).unwrap();
    assert_eq!(named.title, "Alpha");

    let listed = list_inner(&state).unwrap();
    assert_eq!(
        listed.iter().map(|s| s.title.as_str()).collect::<Vec<_>>(),
        ["Alpha", "New chat"]
    );
    assert!(messages_inner(&state, &created.id).unwrap().is_empty());

    let _ = std::fs::remove_file(&path);
}

#[test]
fn rename_pin_unread_fork_archive_roundtrip_and_persist() {
    let (state, path) = test_state("mutations");
    let created = create_inner(&state, Some("Doc".into()), None).unwrap();

    assert!(rename_inner(&state, &created.id, "  Final  ").unwrap());
    assert!(!rename_inner(&state, &created.id, "   ").unwrap());
    assert!(!rename_inner(&state, "missing", "Nope").unwrap());
    assert!(set_pinned_inner(&state, &created.id, true).unwrap());
    assert!(set_unread_inner(&state, &created.id, true).unwrap());

    let forked = fork_inner(&state, &created.id).unwrap().expect("fork");
    assert_eq!(forked.title, "Copy of Final");
    assert!(!forked.pinned && !forked.unread);
    assert!(fork_inner(&state, "missing").unwrap().is_none());

    // Mutations reached disk.
    let reloaded = AgentState::with_store_path(path.clone());
    let listed = list_inner(&reloaded).unwrap();
    assert_eq!(listed[0].title, "Copy of Final");
    assert_eq!(listed[1].title, "Final");
    assert!(listed[1].pinned && listed[1].unread);

    assert!(archive_inner(&state, &created.id).unwrap());
    assert!(!archive_inner(&state, &created.id).unwrap());
    assert_eq!(list_inner(&state).unwrap().len(), 1);

    let _ = std::fs::remove_file(&path);
}

#[test]
fn create_with_root_binds_canonical_and_blank_is_rootless() {
    let (state, path) = test_state("root");
    let dir = std::env::temp_dir().join(format!(
        "redchats-agent-sessions-root-{}",
        std::process::id()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    let canonical = crate::agent::host::validate_root_dir(&dir)
        .unwrap()
        .to_string_lossy()
        .into_owned();

    let bound = create_inner(&state, None, Some(dir.to_string_lossy().into_owned())).unwrap();
    assert_eq!(bound.root.as_deref(), Some(canonical.as_str()));

    // Blank root = honestly rootless, not the process cwd.
    let blank = create_inner(&state, None, Some("  ".into())).unwrap();
    assert_eq!(blank.root, None);

    // The binding survives a reload from disk; forks inherit it.
    let forked = fork_inner(&state, &bound.id).unwrap().expect("fork");
    assert_eq!(forked.root.as_deref(), Some(canonical.as_str()));
    let reloaded = AgentState::with_store_path(path.clone());
    let listed = list_inner(&reloaded).unwrap();
    assert!(
        listed
            .iter()
            .any(|s| s.id == bound.id && s.root.as_deref() == Some(canonical.as_str())),
        "{listed:?}"
    );

    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn create_with_invalid_root_errors_and_creates_nothing() {
    let (state, path) = test_state("badroot");
    let missing = std::env::temp_dir().join("redchats-agent-sessions-no-such-dir-xyz");
    let error =
        create_inner(&state, None, Some(missing.to_string_lossy().into_owned())).unwrap_err();
    assert!(error.contains("project root"), "{error}");
    assert!(list_inner(&state).unwrap().is_empty());
    let _ = std::fs::remove_file(&path);
}

// --- turn root binding (run_turn_inner; kept here so the turns
// test suite stays at its baselined size) ---

use redchats_agent_core::client::{ModelClient, ModelReply, ToolCallReq};
use redchats_tools::ToolSpec;

struct StubClient {
    reply: ModelReply,
}
impl ModelClient for StubClient {
    fn complete(&mut self, _h: &[Message], _t: &[ToolSpec]) -> Result<ModelReply, String> {
        Ok(self.reply.clone())
    }
}
struct SeqStub {
    replies: std::collections::VecDeque<ModelReply>,
}
impl ModelClient for SeqStub {
    fn complete(&mut self, _h: &[Message], _t: &[ToolSpec]) -> Result<ModelReply, String> {
        Ok(self.replies.pop_front().unwrap_or_default())
    }
}
fn bind_dirs(tag: &str) -> std::path::PathBuf {
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-agent-bind-{tag}-{}-{}",
        std::process::id(),
        N.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
    ));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}
fn turn(
    state: &AgentState,
    id: &str,
    text: &str,
    cwd: &str,
    stub: &mut (dyn ModelClient + Send),
) -> String {
    crate::agent::turns::run_turn_inner(state, id, text, "stub-model", cwd, stub, None, None)
        .unwrap()
        .result
        .status
}

#[test]
fn first_send_in_a_folder_binds_root_and_derives_title() {
    let (state, path) = test_state("bind");
    let dir = bind_dirs("a");
    let session = create_inner(&state, None, None).unwrap();
    assert_eq!(session.title, "New chat");
    let mut stub = StubClient {
        reply: ModelReply { reasoning: String::new(), text: "ok".into(),
            tool_calls: Vec::new(),
        },
    };
    assert_eq!(
        turn(
            &state,
            &session.id,
            "hello folder binding",
            dir.to_str().unwrap(),
            &mut stub
        ),
        "completed"
    );
    let canonical = crate::agent::host::validate_root_dir(&dir)
        .unwrap()
        .to_string_lossy()
        .into_owned();
    let listed = list_inner(&state).unwrap();
    assert_eq!(listed[0].root.as_deref(), Some(canonical.as_str()));
    assert_eq!(listed[0].title, "hello folder binding");
    let reloaded = AgentState::with_store_path(path.clone());
    assert_eq!(
        list_inner(&reloaded).unwrap()[0].root.as_deref(),
        Some(canonical.as_str())
    );
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn bound_root_is_authoritative_over_a_different_send_cwd() {
    let (state, path) = test_state("auth");
    let dir_a = bind_dirs("auth-a");
    let dir_b = bind_dirs("auth-b");
    let session = create_inner(
        &state,
        Some("Chat".into()),
        Some(dir_a.to_string_lossy().into_owned()),
    )
    .unwrap();
    let mut seq = SeqStub {
        replies: [
            ModelReply { reasoning: String::new(), text: String::new(),
                tool_calls: vec![ToolCallReq {
                    name: "write_file".into(),
                    args_json: r#"{"path":"marker.txt","content":"x"}"#.into(),
                    id: None,
                }],
            },
            ModelReply { reasoning: String::new(), text: "written".into(),
                tool_calls: Vec::new(),
            },
        ]
        .into_iter()
        .collect(),
    };
    assert_eq!(
        turn(
            &state,
            &session.id,
            "write the marker",
            dir_b.to_str().unwrap(),
            &mut seq
        ),
        "completed"
    );
    assert!(
        dir_a.join("marker.txt").exists(),
        "marker must land in the bound root"
    );
    assert!(
        !dir_b.join("marker.txt").exists(),
        "marker must not land in the send cwd"
    );
    let canonical = crate::agent::host::validate_root_dir(&dir_a)
        .unwrap()
        .to_string_lossy()
        .into_owned();
    assert_eq!(
        list_inner(&state).unwrap()[0].root.as_deref(),
        Some(canonical.as_str())
    );
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_dir_all(&dir_a);
    let _ = std::fs::remove_dir_all(&dir_b);
}

#[test]
fn empty_send_cwd_stays_rootless() {
    let (state, path) = test_state("emptycwd");
    let session = create_inner(&state, Some("Chat".into()), None).unwrap();
    let mut stub = StubClient {
        reply: ModelReply { reasoning: String::new(), text: "ok".into(),
            tool_calls: Vec::new(),
        },
    };
    assert_eq!(turn(&state, &session.id, "hi", "", &mut stub), "completed");
    assert_eq!(list_inner(&state).unwrap()[0].root, None);
    let _ = std::fs::remove_file(&path);
}

#[test]
fn models_from_session_value_prefers_catalog() {
    let value = json!({
        "models": ["plain-id"],
        "modelCatalog": [
            {"id": "m1", "label": "Model One", "configured": true, "description": "fast"},
            {"id": "m2", "label": "Model Two", "configured": false, "unavailableReason": "no key"},
            {"id": "m1", "label": "Duplicate"}
        ]
    });
    let models = models_from_session_value(&value);
    assert_eq!(models.len(), 2);
    assert_eq!(models[0].label, "Model One");
    assert_eq!(models[0].facts.as_deref(), Some("fast"));
    assert_eq!(models[0].unavailable, None);
    assert_eq!(models[1].unavailable.as_deref(), Some("no key"));
}

#[test]
fn models_from_session_value_falls_back_to_id_list() {
    let value = json!({"models": ["a", "b", "a", 42]});
    let models = models_from_session_value(&value);
    assert_eq!(
        models.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(),
        ["a", "b"]
    );
    assert!(models.iter().all(|m| m.label == m.id));
}

#[test]
fn models_from_env_list_trims_and_dedupes() {
    let models = models_from_env_list(Some(" gpt-x , , gpt-y,gpt-x "));
    assert_eq!(
        models.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(),
        ["gpt-x", "gpt-y"]
    );
    assert!(models_from_env_list(None).is_empty());
    assert!(models_from_env_list(Some("")).is_empty());
}
