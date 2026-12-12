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

mod active_turn;
pub mod convert;
pub mod snapshots;
pub mod turn_context;
pub mod turn_loop;

pub use turn_context::{ApprovalMode, PlanBuildInfo, PlanBuildTodo, TurnContext, TurnMode};

use std::collections::HashMap;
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
    /// Assistant id minted ahead of a streaming turn (see
    /// [`SessionService::reserve_assistant_id`]); consumed by the
    /// next successful `complete_assistant`, or dropped by
    /// [`SessionService::clear_reserved_assistant`].
    reserved_assistant_id: Option<String>,
    assistant_ids_by_thread: HashMap<String, String>,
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
        let (next_message_counter, next_turn_id) = initial_counters(&engine);
        Self {
            engine,
            next_message_counter,
            next_turn_id,
            reserved_assistant_id: None,
            assistant_ids_by_thread: HashMap::new(),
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
    /// `root` binds the session to a workspace folder for sidebar
    /// grouping; `None` stays rootless until a host binds it on the
    /// first send inside a folder (see `bind_root_if_absent`).
    pub fn create(
        &mut self,
        title: &str,
        now_label: &str,
        root: Option<&str>,
    ) -> SessionItem {
        let record = self.engine.create_session(title, root);
        if record.updated_label == now_label {
            return convert::thread_to_session_item(&record);
        }
        let tasks = self.engine.tasks().clone();
        let mut file = self.engine.to_thread_store_file();
        if let Some(thread) = file.threads.iter_mut().find(|t| t.id == record.id) {
            thread.updated_label = now_label.to_owned();
            thread.updated_at = 0;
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

    /// A worker owns one fresh child thread. Reserve its user and final
    /// assistant IDs here so parallel transcripts keep the shared sequence.
    fn isolate_delegated_turn(&mut self, thread_id: &str) -> Self {
        let mut child = Self::new();
        if let Some(thread) = self.engine.get(thread_id) {
            child.engine.create_session_with_id(thread_id, &thread.title, thread.root.as_deref());
        }
        child.next_message_counter = self.next_message_counter;
        self.next_message_counter += 2;
        child
    }

    fn adopt_delegated_messages(&mut self, thread_id: &str, child: &Self) {
        for record in child.engine.messages(thread_id) {
            self.engine.append_message(thread_id, record, "now");
        }
    }

    /// Append a user message (built as a protocol `Message::User`,
    /// then converted to the record vocabulary). Returns `false`
    /// for an unknown session, without consuming a message id.
    pub fn append_user(&mut self, thread_id: &str, text: &str, now_label: &str) -> bool {
        self.append_user_with_mode(thread_id, text, now_label, None)
    }

    fn append_user_with_mode(&mut self, thread_id: &str, text: &str, now_label: &str, mode: Option<String>) -> bool {
        if self.engine.get(thread_id).is_none() {
            return false;
        }
        let message = Message::User {
            mode,
            id: self.next_message_id("user"),
            text: text.to_owned(),
        };
        let record = convert::protocol_message_to_record(message);
        self.engine.append_message(thread_id, record, now_label)
    }

    /// Mint the id the next completed assistant message will carry,
    /// ahead of streaming, and remember it as the reservation the
    /// next successful [`complete_assistant`](Self::complete_assistant)
    /// consumes. The id draws from the same shared counter as every
    /// other message id (`assistant-{n}` via `next_message_id`), so
    /// it can never collide with a user/tool message minted in
    /// between. Reserving again replaces any previous reservation;
    /// the replaced id is burned (the counter is monotonic, ids are
    /// never reused).
    pub fn reserve_assistant_id(&mut self) -> String {
        let id = self.next_message_id("assistant");
        self.reserved_assistant_id = Some(id.clone());
        id
    }

    /// Drop any reserved assistant id without using it. For turns
    /// that end without an assistant message (e.g. needs-approval /
    /// max-steps outcomes, which never call `complete_assistant`):
    /// the reserved id is burned, never reused. Clearing with no
    /// reservation pending is a no-op.
    pub fn clear_reserved_assistant(&mut self) {
        self.reserved_assistant_id = None;
    }

    /// Reserve the assistant row for a specific live conversation.
    pub fn reserve_assistant_for(&mut self, thread_id: &str) -> String {
        let id = self.next_message_id("assistant");
        self.assistant_ids_by_thread.insert(thread_id.to_owned(), id.clone());
        id
    }

    /// Retire a conversation's reservation after its stream settles.
    pub fn clear_reserved_assistant_for(&mut self, thread_id: &str) {
        self.assistant_ids_by_thread.remove(thread_id);
    }

    /// Append a completed assistant message. `thought_label`, when
    /// given, renders as the message's thought row; `thought_body`
    /// and `worked_label` start as `None` (use
    /// [`Self::complete_assistant_labeled`] to stamp them). If an assistant id was
    /// reserved via [`reserve_assistant_id`](Self::reserve_assistant_id)
    /// it becomes this message's id and the reservation is consumed
    /// (exactly once); otherwise a fresh counter id is minted.
    /// Returns `false` for an unknown session, without consuming a
    /// message id or the reservation.
    pub fn complete_assistant(
        &mut self,
        thread_id: &str,
        text: &str,
        thought_label: Option<&str>,
        now_label: &str,
    ) -> bool {
        self.complete_assistant_labeled(thread_id, text, thought_label, None, None, now_label)
    }

    /// Like [`Self::complete_assistant`], additionally stamping the
    /// provider reasoning (`thought_body`, the round's expandable
    /// thought text) and the measured whole-turn duration
    /// (`worked_label`, e.g. `"1m 9s"`) the UI renders as its
    /// "Worked for …" row.
    pub fn complete_assistant_labeled(
        &mut self,
        thread_id: &str,
        text: &str,
        thought_label: Option<&str>,
        thought_body: Option<&str>,
        worked_label: Option<&str>,
        now_label: &str,
    ) -> bool {
        if self.engine.get(thread_id).is_none() {
            return false;
        }
        let id = match self.assistant_ids_by_thread.remove(thread_id)
            .or_else(|| self.reserved_assistant_id.take()) {
            Some(reserved) => reserved,
            None => self.next_message_id("assistant"),
        };
        let message = Message::Assistant {
            id,
            text: text.to_owned(),
            thought_label: thought_label.map(str::to_owned),
            thought_body: thought_body.map(str::to_owned),
            worked_label: worked_label.map(str::to_owned),
        };
        let record = convert::protocol_message_to_record(message);
        self.engine.append_message(thread_id, record, now_label)
    }

    /// Append one intermediate assistant segment from a model round
    /// that is about to dispatch tools (its lead-in text and/or
    /// reasoning), so the transcript keeps the round's thought row
    /// and lead-in in order between tool batches instead of dropping
    /// them. Always mints a fresh id — never consumes the reserved
    /// final-message id. Returns the appended message for observers,
    /// or `None` for an unknown session.
    pub fn append_assistant_segment(
        &mut self,
        thread_id: &str,
        text: &str,
        thought_label: Option<&str>,
        thought_body: Option<&str>,
        now_label: &str,
    ) -> Option<Message> {
        if self.engine.get(thread_id).is_none() {
            return None;
        }
        let message = Message::Assistant {
            id: self.next_message_id("assistant"),
            text: text.to_owned(),
            thought_label: thought_label.map(str::to_owned),
            thought_body: thought_body.map(str::to_owned),
            worked_label: None,
        };
        let record = convert::protocol_message_to_record(message.clone());
        self.engine.append_message(thread_id, record, now_label);
        Some(message)
    }

    /// Persist the session's live status (`running` / `waiting` /
    /// `done`) so sidebar state is host truth, not a frontend guess.
    /// `false` for an unknown session.
    pub fn set_session_status(&mut self, thread_id: &str, status: &str) -> bool {
        self.engine.set_status(thread_id, status)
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

    /// The workspace root a session is bound to, if any (`None` for
    /// an unknown or rootless session).
    pub fn session_root(&self, thread_id: &str) -> Option<String> {
        self.engine
            .get(thread_id)
            .and_then(|thread| thread.root.clone())
    }

    /// Bind a workspace root to a still-rootless session (the host's
    /// first-send-in-a-folder rule). `true` only when this call bound
    /// it; an already-bound session keeps its root.
    pub fn bind_root_if_absent(&mut self, thread_id: &str, root: &str) -> bool {
        self.engine.bind_root_if_absent(thread_id, root)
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
        self.begin_turn_with_mode(thread_id, model, approval_mode, cwd, TurnMode::Code)
    }

    /// Begin a turn with an explicit composer mode. Existing callers
    /// use [`Self::begin_turn`] and retain the Build-capable Code default.
    pub fn begin_turn_with_mode(
        &mut self,
        thread_id: &str,
        model: &str,
        approval_mode: ApprovalMode,
        cwd: PathBuf,
        mode: TurnMode,
    ) -> TurnContext {
        self.next_turn_id += 1;
        TurnContext {
            turn_id: self.next_turn_id,
            thread_id: thread_id.to_owned(),
            model: model.to_owned(),
            approval_mode,
            mode,
            cwd,
            subagent_model: None,
            plan_build: None,
        }
    }

    fn next_message_id(&mut self, prefix: &str) -> String {
        self.next_message_counter += 1;
        format!("{prefix}-{}", self.next_message_counter)
    }
}

/// Resume the message and turn sequences from existing transcript IDs.
fn initial_counters(engine: &EngineState) -> (u64, u64) {
    engine
        .list_sessions()
        .iter()
        .flat_map(|summary| engine.messages(&summary.id))
        .fold((0, 0), |(message, turn), record| {
            let id = record.id();
            let tool_turn = id.strip_prefix("tool-").or_else(|| id.strip_prefix("steer-"))
                .and_then(|rest| rest.split_once('-'))
                .and_then(|(turn, _)| turn.parse::<u64>().ok())
                .unwrap_or(0);
            (message.max(message_counter_suffix(id).unwrap_or(0)), turn.max(tool_turn))
        })
}

fn message_counter_suffix(id: &str) -> Option<u64> {
    ["user-", "assistant-"]
        .iter()
        .find_map(|prefix| id.strip_prefix(prefix))
        .and_then(|rest| rest.parse().ok())
}

#[cfg(test)]
#[path = "tests.rs"]
mod tests;
