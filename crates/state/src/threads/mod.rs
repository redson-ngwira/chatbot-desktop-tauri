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
//!   wall clock and stays deterministic in tests;
//! - a session may carry the canonical workspace `root` it was created
//!   (or first sent) in; forks inherit it, and the first user message
//!   in a still-default-titled (`New chat`) session derives its title
//!   from that message (see [`derive_title`]).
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
        // A persisted "running" can only be a crash-interrupted turn:
        // no host is running it now, so it settles to "done" at load.
        let threads = file
            .threads
            .into_iter()
            .map(|mut thread| {
                if thread.status.as_deref() == Some("running") {
                    thread.status = Some("done".to_owned());
                }
                thread
            })
            .collect();
        Self {
            threads,
            tasks: TaskStore::new(),
            session_counter,
        }
    }

    /// Set (overwrite) a session's live status (`running` /
    /// `waiting` / `done`). `false` for an unknown session.
    pub fn set_status(&mut self, id: &str, status: &str) -> bool {
        match self.thread_mut(id) {
            Some(thread) => {
                thread.status = Some(status.to_owned());
                true
            }
            None => false,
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
    /// becomes `list_sessions()[0]`. `root` is the canonical workspace
    /// folder the session belongs to; a blank root is stored as
    /// rootless (`None`, the sidebar's No Repo bucket). Validating
    /// that the folder exists is the host's job, not this layer's.
    pub fn create_session(&mut self, title: &str, root: Option<&str>) -> ThreadRecord {
        let id = self.next_id("new-chat");
        self.create_session_with_id(&id, title, root)
    }

    /// Create a session with a caller-supplied id, at the front of the
    /// list. The caller is responsible for id uniqueness; the shared
    /// counter is advanced past numeric `new-chat-`/`fork-` suffixes so
    /// later generated ids do not collide with this one.
    pub fn create_session_with_id(
        &mut self,
        id: &str,
        title: &str,
        root: Option<&str>,
    ) -> ThreadRecord {
        self.bump_counter_for_id(id);
        let record = ThreadRecord {
            id: id.to_owned(),
            title: normalized_title(title),
            updated_at: redchats_thread_store::epoch_now(),
            updated_label: "now".to_owned(),
            status: Some("done".to_owned()),
            unread: false,
            pinned: false,
            root: normalized_root(root),
            messages: Vec::new(),
        };
        self.threads.insert(0, record.clone());
        record
    }

    /// Set aside session IDs for a turn running outside the shared index lock.
    pub fn reserve_session_ids(&mut self, count: u64) -> u64 {
        let previous = self.session_counter;
        self.session_counter += count;
        previous
    }

    pub fn advance_session_counter(&mut self, counter: u64) {
        self.session_counter = self.session_counter.max(counter);
    }

    pub fn adopt_session(&mut self, record: ThreadRecord) {
        if self.get(&record.id).is_none() {
            self.bump_counter_for_id(&record.id);
            self.threads.insert(0, record);
        }
    }

    pub fn append_message_if_new(&mut self, id: &str, message: MessageRecord, now_label: &str) {
        if self.get(id).is_some_and(|thread| !thread.messages.iter().any(|row| row.id() == message.id())) {
            self.append_message(id, message, now_label);
        }
    }

    /// Set (overwrite) a session's workspace root. `false` for an
    /// unknown session or a blank root.
    pub fn set_root(&mut self, id: &str, root: &str) -> bool {
        let Some(root) = normalized_root(Some(root)) else {
            return false;
        };
        match self.thread_mut(id) {
            Some(thread) => {
                thread.root = Some(root);
                true
            }
            None => false,
        }
    }

    /// Bind a workspace root only when the session is still rootless
    /// (the host's first-send-in-a-folder rule). Returns `true` only
    /// when this call bound the root; an already-bound session keeps
    /// its original root and returns `false`.
    pub fn bind_root_if_absent(&mut self, id: &str, root: &str) -> bool {
        let Some(root) = normalized_root(Some(root)) else {
            return false;
        };
        match self.thread_mut(id) {
            Some(thread) if thread.root.is_none() => {
                thread.root = Some(root);
                true
            }
            _ => false,
        }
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

    /// Replace an existing message in place, preserving transcript order.
    pub fn replace_message(&mut self, thread_id: &str, message: MessageRecord) -> bool {
        let Some(thread) = self.thread_mut(thread_id) else { return false };
        let Some(row) = thread.messages.iter_mut().rev().find(|row| row.id() == message.id()) else {
            return false;
        };
        *row = message;
        true
    }

    /// Append a message and set the session's `updated_label` to the
    /// caller-supplied `now_label` (e.g. `"now"`, as the mock's `send`
    /// does). Returns `false` for an unknown session; the message is
    /// dropped in that case.
    pub fn append_message(&mut self, id: &str, msg: MessageRecord, now_label: &str) -> bool {
        // Title derivation: the first user message in a session still
        // carrying the default title names the session (the sidebar
        // otherwise fills with identical "New chat" rows). Explicit
        // titles and fork titles ("Copy of …") are never touched.
        let derived = match &msg {
            MessageRecord::User { text, .. } => derive_title(text),
            _ => None,
        };
        match self.thread_mut(id) {
            Some(thread) => {
                if thread.title == DEFAULT_TITLE
                    && let Some(title) = derived
                {
                    thread.title = title;
                }
                thread.messages.push(msg);
                thread.updated_label = now_label.to_owned();
                thread.updated_at = redchats_thread_store::epoch_now();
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
        let (title, messages, root) = {
            let source = self.get(id)?;
            (
                format!("Copy of {}", source.title),
                source.messages.clone(),
                source.root.clone(),
            )
        };
        let new_id = self.next_id("fork");
        let record = ThreadRecord {
            id: new_id,
            title,
            updated_at: redchats_thread_store::epoch_now(),
            updated_label: "now".to_owned(),
            status: Some("done".to_owned()),
            unread: false,
            pinned: false,
            root,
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

/// The default title every fresh session starts with; the first user
/// message replaces it (see `append_message`).
const DEFAULT_TITLE: &str = "New chat";

/// Mock default: `createSession` always titles the session `New chat`;
/// a caller-supplied blank title here falls back to the same.
fn normalized_title(title: &str) -> String {
    let title = title.trim();
    if title.is_empty() {
        DEFAULT_TITLE.to_owned()
    } else {
        title.to_owned()
    }
}

/// Trim a caller-supplied root; blank means rootless.
fn normalized_root(root: Option<&str>) -> Option<String> {
    root.map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
}

/// Sidebar title derived from a first user message: whitespace runs
/// collapse to single spaces, the result is capped at 48 chars (with
/// an ellipsis when truncated). `None` for blank messages.
fn derive_title(text: &str) -> Option<String> {
    const MAX_CHARS: usize = 48;
    let text = if text.starts_with("<side-chat-context>\n") {
        text.split_once("\n</side-chat-context>\n\n").map_or(text, |(_, question)| question)
    } else {
        text
    };
    let collapsed = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() {
        return None;
    }
    if collapsed.chars().count() <= MAX_CHARS {
        return Some(collapsed);
    }
    let truncated: String = collapsed.chars().take(MAX_CHARS).collect();
    Some(format!("{truncated}…"))
}

fn counter_suffix(id: &str) -> u64 {
    ["new-chat-", "fork-"]
        .iter()
        .find_map(|prefix| id.strip_prefix(prefix))
        .and_then(|rest| rest.parse().ok())
        .unwrap_or(0)
}
#[cfg(test)]
mod tests;
