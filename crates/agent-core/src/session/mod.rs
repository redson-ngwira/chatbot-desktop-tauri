//! session — the agent-core session service.
//!
//! [`SessionService`] wraps `redchats-state`'s `EngineState` (the
//! live, newest-first thread store; see
//! `docs/decisions/2026-12-08-agent-backend-enterprise-structure.md`)
//! and exposes it in the `redchats-protocol` vocabulary
//! ([`SessionItem`]/[`Message`]) that callers outside this crate
//! speak. All translation between the two vocabularies goes through
//! [`convert`] — the one converter module — so the protocol/record
//! divergence has exactly one home.
//!
//! Semantics (ids, ordering, blank-title handling, fork/archive)
//! are `EngineState`'s and are deliberately not re-implemented here:
//! last writer wins there. Message and turn ids allocated by this
//! service are deterministic monotonic counters (no wall clock, no
//! randomness), mirroring the mock data source's counters in
//! `src/code-mode/app/data.ts`.

pub mod convert;
pub mod snapshots;
pub mod turn_context;
pub mod turn_loop;

pub use turn_context::{ApprovalMode, TurnContext};

use std::path::PathBuf;

use redchats_protocol::{Message, SessionItem};
use redchats_state::EngineState;
use redchats_thread_store::ThreadStoreFile;

/// Session service over an [`EngineState`].
///
/// Owns the engine plus the two allocation counters this layer adds:
/// the shared message-id counter (user and assistant messages draw
/// from one sequence, `${prefix}-{n}`, as in the mock) and the turn
/// counter behind [`TurnContext::turn_id`].
#[derive(Debug, Clone, Default)]
pub struct SessionService {
    engine: EngineState,
    next_message_counter: u64,
    next_turn_id: u64,
}

impl SessionService {
    /// A service over a fresh, empty engine.
    pub fn new() -> Self {
        Self::default()
    }

    /// Wrap an existing engine (e.g. one seeded from a store file).
    /// The message counter is advanced past any existing
    /// `user-{n}`/`assistant-{n}` message ids so appended messages
    /// cannot collide with seeded ones.
    pub fn from_engine(engine: EngineState) -> Self {
        let next_message_counter = initial_message_counter(&engine);
        Self {
            engine,
            next_message_counter,
            next_turn_id: 0,
        }
    }

    /// Wrap an engine adopted from a persisted store file.
    pub fn from_thread_store(file: ThreadStoreFile) -> Self {
        Self::from_engine(EngineState::from_thread_store(file))
    }

    /// Snapshot the threads as a persistable store file (tasks are
    /// in-memory only in `EngineState` and are not included; see its
    /// `to_thread_store_file`).
    pub fn to_thread_store_file(&self) -> ThreadStoreFile {
        self.engine.to_thread_store_file()
    }

    /// The wrapped engine (read-only).
    pub fn engine(&self) -> &EngineState {
        &self.engine
    }

    /// The wrapped engine (mutable escape hatch for engine-level
    /// operations this service does not wrap yet, e.g. tasks).
    /// Callers mutating through here are responsible for id
    /// uniqueness, exactly as with `EngineState::create_session_with_id`.
    pub fn engine_mut(&mut self) -> &mut EngineState {
        &mut self.engine
    }

    /// Create a session and return its sidebar row.
    ///
    /// Title handling, id allocation (`new-chat-{n}`) and defaults
    /// are `EngineState::create_session`'s. The caller's
    /// `now_label` is honoured as the stored `updated_label`:
    /// `EngineState` creation hardcodes `"now"` and exposes no label
    /// setter, so a different label is applied by rebuilding the
    /// engine through its store file (preserving the in-memory task
    /// store, which a plain `from_thread_store` would drop). That
    /// rebuild recomputes the session counter from live ids — the
    /// same semantics as loading a persisted store — until the
    /// state layer grows a label setter and this shim can go.
    pub fn create(&mut self, title: &str, now_label: &str) -> SessionItem {
        let record = self.engine.create_session(title);
        if record.updated_label == now_label {
            return convert::thread_to_session_item(&record);
        }
        let tasks = self.engine.tasks().clone();
        let mut file = self.engine.to_thread_store_file();
        if let Some(thread) = file.threads.iter_mut().find(|t| t.id == record.id) {
            thread.updated_label = now_label.to_owned();
        }
        let mut engine = EngineState::from_thread_store(file);
        *engine.tasks_mut() = tasks;
        self.engine = engine;
        match self.engine.get(&record.id) {
            Some(thread) => convert::thread_to_session_item(thread),
            None => {
                let mut item = convert::thread_to_session_item(&record);
                item.updated_label = now_label.to_owned();
                item
            }
        }
    }

    /// All sessions, newest-first, as protocol sidebar rows.
    pub fn list(&self) -> Vec<SessionItem> {
        self.engine
            .list_sessions()
            .iter()
            .map(convert::summary_to_session_item)
            .collect()
    }

    /// The messages of a session in protocol vocabulary; empty for
    /// an unknown session (`EngineState` semantics).
    pub fn messages(&self, thread_id: &str) -> Vec<Message> {
        self.engine
            .messages(thread_id)
            .into_iter()
            .map(convert::record_message_to_protocol)
            .collect()
    }

    /// Append a user message (built as a protocol `Message::User`,
    /// then converted to the record vocabulary). Returns `false`
    /// for an unknown session, without consuming a message id.
    pub fn append_user(&mut self, thread_id: &str, text: &str, now_label: &str) -> bool {
        if self.engine.get(thread_id).is_none() {
            return false;
        }
        let message = Message::User {
            id: self.next_message_id("user"),
            text: text.to_owned(),
        };
        let record = convert::protocol_message_to_record(message);
        self.engine.append_message(thread_id, record, now_label)
    }

    /// Append a completed assistant message. `thought_label`, when
    /// given, renders as the message's thought row; `thought_body`
    /// and `worked_label` start as `None` (a later wave fills them
    /// from streaming/thinking state). Returns `false` for an
    /// unknown session, without consuming a message id.
    pub fn complete_assistant(
        &mut self,
        thread_id: &str,
        text: &str,
        thought_label: Option<&str>,
        now_label: &str,
    ) -> bool {
        if self.engine.get(thread_id).is_none() {
            return false;
        }
        let message = Message::Assistant {
            id: self.next_message_id("assistant"),
            text: text.to_owned(),
            thought_label: thought_label.map(str::to_owned),
            thought_body: None,
            worked_label: None,
        };
        let record = convert::protocol_message_to_record(message);
        self.engine.append_message(thread_id, record, now_label)
    }

    /// Archive a session: removes it together with its messages.
    /// Returns whether the session existed.
    pub fn archive(&mut self, thread_id: &str) -> bool {
        self.engine.archive(thread_id)
    }

    /// Fork a session (deep-copied messages, `Copy of {title}`), or
    /// `None` for an unknown session.
    pub fn fork(&mut self, thread_id: &str) -> Option<SessionItem> {
        self.engine
            .fork(thread_id)
            .as_ref()
            .map(convert::thread_to_session_item)
    }

    /// Begin a turn: allocate the next monotonic turn id and
    /// snapshot the turn context. Does not check that the thread
    /// exists — the caller owns session lifetime; this only stamps
    /// the context the turn runs against.
    pub fn begin_turn(
        &mut self,
        thread_id: &str,
        model: &str,
        approval_mode: ApprovalMode,
        cwd: PathBuf,
    ) -> TurnContext {
        self.next_turn_id += 1;
        TurnContext {
            turn_id: self.next_turn_id,
            thread_id: thread_id.to_owned(),
            model: model.to_owned(),
            approval_mode,
            cwd,
        }
    }

    fn next_message_id(&mut self, prefix: &str) -> String {
        self.next_message_counter += 1;
        format!("{prefix}-{}", self.next_message_counter)
    }
}

/// Highest `user-{n}`/`assistant-{n}` suffix already present in the
/// engine, so [`SessionService::from_engine`] continues the shared
/// message counter instead of reissuing ids.
fn initial_message_counter(engine: &EngineState) -> u64 {
    engine
        .list_sessions()
        .iter()
        .flat_map(|summary| engine.messages(&summary.id))
        .filter_map(|record| message_counter_suffix(record.id()))
        .max()
        .unwrap_or(0)
}

fn message_counter_suffix(id: &str) -> Option<u64> {
    ["user-", "assistant-"]
        .iter()
        .find_map(|prefix| id.strip_prefix(prefix))
        .and_then(|rest| rest.parse().ok())
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_thread_store::MessageRecord;

    #[test]
    fn create_list_newest_first_with_caller_label() {
        let mut service = SessionService::new();
        let alpha = service.create("Alpha", "5m");
        let beta = service.create("Beta", "now");

        assert_eq!(alpha.id, "new-chat-1");
        assert_eq!(beta.id, "new-chat-2");
        // The caller-supplied label is what gets stored, not the
        // engine's hardcoded creation label.
        assert_eq!(alpha.updated_label, "5m");
        assert_eq!(beta.updated_label, "now");
        assert_eq!(alpha.status.as_deref(), Some("done"));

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
        assert_eq!(service.create("   ", "now").title, "New chat");
    }

    #[test]
    fn append_user_and_complete_assistant_build_protocol_messages() {
        let mut service = SessionService::new();
        let session = service.create("Chat", "now");

        assert!(service.append_user(&session.id, "hello", "1m"));
        assert!(service.complete_assistant(&session.id, "hi there", Some("Thought briefly"), "1m"));
        assert!(service.complete_assistant(&session.id, "again", None, "2m"));

        assert_eq!(
            service.messages(&session.id),
            vec![
                Message::User {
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
        let session = service.create("Chat", "now");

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
        let one = service.create("One", "now");
        let two = service.create("Two", "now");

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
        let seeded = engine.create_session("Seeded");
        engine.append_message(
            &seeded.id,
            MessageRecord::User {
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
        let source = service.create("Design doc", "now");
        assert!(service.append_user(&source.id, "one", "now"));

        let forked = service.fork(&source.id).expect("known session forks");
        assert_eq!(forked.title, "Copy of Design doc");
        assert_eq!(service.messages(&forked.id), service.messages(&source.id));
        assert!(service.fork("missing").is_none());

        assert!(service.archive(&source.id));
        assert!(service.messages(&source.id).is_empty());
        assert!(!service.archive(&source.id));
    }
}
