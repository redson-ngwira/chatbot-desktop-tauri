//! threads — the in-memory engine store for sessions/threads.
//!
//! Semantics mirror the frontend mock data source
//! (`src/code-mode/app/data.ts`, `createMockDataSource`):
//!
//! - sessions are newest-first (creating/forking `unshift`s at the front);
//! - ids come from one shared monotonic counter (`new-chat-{n}` for new
//!   sessions, `fork-{n}` for forks — the mock uses a single
//!   `sessionCounter` for both, so the first fork after one create is
//!   `fork-2`);
//! - rename ignores blank titles (after trimming);
//! - fork deep-copies the messages and titles the copy `Copy of {title}`;
//! - archive removes the session together with its messages;
//! - appending a message sets the session's `updated_label` — supplied
//!   explicitly by the caller (`now_label`) so this logic never reads a
//!   wall clock and stays deterministic in tests.
//!
//! Record shapes live in `redchats-thread-store`; this module owns the
//! live, mutable collection.

use redchats_thread_store::{MessageRecord, SessionSummary, ThreadRecord, ThreadStoreFile};

use crate::tasks::TaskStore;

/// In-memory engine state: newest-first threads plus the task store.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct EngineState {
    threads: Vec<ThreadRecord>,
    tasks: TaskStore,
    session_counter: u64,
}

impl EngineState {
    pub fn new() -> Self {
        Self::default()
    }

    /// Adopt the threads from a persisted store file. The id counter is
    /// advanced past any `new-chat-{n}`/`fork-{n}` ids already present so
    /// generated ids cannot collide with loaded ones. Tasks start empty:
    /// they are not part of `ThreadStoreFile` yet.
    pub fn from_thread_store(file: ThreadStoreFile) -> Self {
        let session_counter = file
            .threads
            .iter()
            .map(|thread| counter_suffix(&thread.id))
            .max()
            .unwrap_or(0);
        Self {
            threads: file.threads,
            tasks: TaskStore::new(),
            session_counter,
        }
    }

    /// Snapshot the threads as a persistable store file (newest-first
    /// order preserved). Tasks are in-memory only and are not included.
    pub fn to_thread_store_file(&self) -> ThreadStoreFile {
        ThreadStoreFile {
            version: redchats_thread_store::STORE_VERSION,
            threads: self.threads.clone(),
        }
    }

    /// Consume the state into a persistable store file. Tasks are
    /// in-memory only and are dropped here (see `to_thread_store_file`).
    pub fn into_thread_store(self) -> ThreadStoreFile {
        ThreadStoreFile {
            version: redchats_thread_store::STORE_VERSION,
            threads: self.threads,
        }
    }

    /// Create a session with a generated `new-chat-{n}` id (shared
    /// monotonic counter). A blank title falls back to `New chat`,
    /// mirroring the mock's `createSession`. Newest-first: the session
    /// becomes `list_sessions()[0]`.
    pub fn create_session(&mut self, title: &str) -> ThreadRecord {
        let id = self.next_id("new-chat");
        self.create_session_with_id(&id, title)
    }

    /// Create a session with a caller-supplied id, at the front of the
    /// list. The caller is responsible for id uniqueness; the shared
    /// counter is advanced past numeric `new-chat-`/`fork-` suffixes so
    /// later generated ids do not collide with this one.
    pub fn create_session_with_id(&mut self, id: &str, title: &str) -> ThreadRecord {
        self.bump_counter_for_id(id);
        let record = ThreadRecord {
            id: id.to_owned(),
            title: normalized_title(title),
            updated_label: "now".to_owned(),
            status: Some("done".to_owned()),
            unread: false,
            pinned: false,
            messages: Vec::new(),
        };
        self.threads.insert(0, record.clone());
        record
    }

    /// Session summaries (no messages), newest-first.
    pub fn list_sessions(&self) -> Vec<SessionSummary> {
        self.threads.iter().map(SessionSummary::from).collect()
    }

    pub fn get(&self, id: &str) -> Option<&ThreadRecord> {
        self.threads.iter().find(|thread| thread.id == id)
    }

    /// Messages of a session (cloned); empty for an unknown session,
    /// mirroring the mock's `messages()` fallback.
    pub fn messages(&self, id: &str) -> Vec<MessageRecord> {
        self.get(id)
            .map(|thread| thread.messages.clone())
            .unwrap_or_default()
    }

    /// Append a message and set the session's `updated_label` to the
    /// caller-supplied `now_label` (e.g. `"now"`, as the mock's `send`
    /// does). Returns `false` for an unknown session; the message is
    /// dropped in that case.
    pub fn append_message(&mut self, id: &str, msg: MessageRecord, now_label: &str) -> bool {
        match self.thread_mut(id) {
            Some(thread) => {
                thread.messages.push(msg);
                thread.updated_label = now_label.to_owned();
                true
            }
            None => false,
        }
    }

    /// Rename a session. Blank titles (after trimming) are a no-op
    /// returning `false`; the stored title is the trimmed one. Like the
    /// mock, renaming does not touch `updated_label`.
    pub fn rename(&mut self, id: &str, title: &str) -> bool {
        let title = title.trim();
        if title.is_empty() {
            return false;
        }
        match self.thread_mut(id) {
            Some(thread) => {
                thread.title = title.to_owned();
                true
            }
            None => false,
        }
    }

    pub fn set_pinned(&mut self, id: &str, pinned: bool) -> bool {
        match self.thread_mut(id) {
            Some(thread) => {
                thread.pinned = pinned;
                true
            }
            None => false,
        }
    }

    pub fn set_unread(&mut self, id: &str, unread: bool) -> bool {
        match self.thread_mut(id) {
            Some(thread) => {
                thread.unread = unread;
                true
            }
            None => false,
        }
    }

    /// Fork a session: deep-copied messages, title `Copy of {title}`,
    /// id from the shared counter (`fork-{n}`), `now`/`done`, flags
    /// reset, inserted newest-first. `None` for an unknown session.
    pub fn fork(&mut self, id: &str) -> Option<ThreadRecord> {
        let source = self.get(id)?;
        let title = format!("Copy of {}", source.title);
        let messages = source.messages.clone();
        let new_id = self.next_id("fork");
        let record = ThreadRecord {
            id: new_id,
            title,
            updated_label: "now".to_owned(),
            status: Some("done".to_owned()),
            unread: false,
            pinned: false,
            messages,
        };
        self.threads.insert(0, record.clone());
        Some(record)
    }

    /// Archive a session: removes it together with its messages.
    /// Returns whether the session existed.
    pub fn archive(&mut self, id: &str) -> bool {
        match self.threads.iter().position(|thread| thread.id == id) {
            Some(index) => {
                self.threads.remove(index);
                true
            }
            None => false,
        }
    }

    pub fn len(&self) -> usize {
        self.threads.len()
    }

    pub fn is_empty(&self) -> bool {
        self.threads.is_empty()
    }

    /// The owned task store (in-memory only; see `crate::tasks`).
    pub fn tasks(&self) -> &TaskStore {
        &self.tasks
    }

    pub fn tasks_mut(&mut self) -> &mut TaskStore {
        &mut self.tasks
    }

    fn thread_mut(&mut self, id: &str) -> Option<&mut ThreadRecord> {
        self.threads.iter_mut().find(|thread| thread.id == id)
    }

    fn next_id(&mut self, prefix: &str) -> String {
        self.session_counter += 1;
        format!("{prefix}-{}", self.session_counter)
    }

    fn bump_counter_for_id(&mut self, id: &str) {
        self.session_counter = self.session_counter.max(counter_suffix(id));
    }
}

/// Mock default: `createSession` always titles the session `New chat`;
/// a caller-supplied blank title here falls back to the same.
fn normalized_title(title: &str) -> String {
    let title = title.trim();
    if title.is_empty() {
        "New chat".to_owned()
    } else {
        title.to_owned()
    }
}

fn counter_suffix(id: &str) -> u64 {
    ["new-chat-", "fork-"]
        .iter()
        .find_map(|prefix| id.strip_prefix(prefix))
        .and_then(|rest| rest.parse().ok())
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn user(text: &str) -> MessageRecord {
        MessageRecord::User {
            id: format!("u-{text}"),
            text: text.to_owned(),
        }
    }

    #[test]
    fn create_is_newest_first_with_sequential_ids_and_defaults() {
        let mut state = EngineState::new();
        let alpha = state.create_session("Alpha");
        let beta = state.create_session("Beta");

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
        assert_eq!(state.create_session("  ").title, "New chat");
        assert_eq!(state.create_session("  Spaced  ").title, "Spaced");

        // A caller-supplied new-chat-N id must not collide later.
        state.create_session_with_id("new-chat-99", "Seeded");
        let next = state.create_session("Next");
        assert_eq!(next.id, "new-chat-100");
        assert_eq!(state.list_sessions()[0].id, "new-chat-100");
    }

    #[test]
    fn rename_ignores_blank_and_trims() {
        let mut state = EngineState::new();
        let session = state.create_session("Draft");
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
        let session = state.create_session("Chat");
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
        let source = state.create_session("Design doc");
        state.append_message(&source.id, user("one"), "now");
        state.append_message(&source.id, user("two"), "now");
        state.set_pinned(&source.id, true);

        let forked = state.fork(&source.id).unwrap();
        // Shared counter: one create consumed 1, so the fork is fork-2.
        assert_eq!(forked.id, "fork-2");
        assert_eq!(forked.title, "Copy of Design doc");
        assert_eq!(forked.status.as_deref(), Some("done"));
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
        let keep = state.create_session("Keep");
        let gone = state.create_session("Gone");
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
        let session = state.create_session("Chat");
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
        assert_eq!(state.create_session("Fresh").id, "new-chat-8");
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
}
