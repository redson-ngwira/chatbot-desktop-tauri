//! thread_manager — a thin thread-lifecycle wrapper over
//! [`SessionService`].
//!
//! `ThreadManager` owns no state of its own: create/list/archive/
//! fork delegate straight to the session service (which delegates
//! to `EngineState`), so the two layers can never disagree about
//! ordering, ids, or fork contents. It exists as the seam the
//! enterprise structure reserves for thread lifecycle policy
//! (retention, limits) in later waves; today it is pure delegation,
//! plus access to the wrapped service for everything else
//! (messages, turns).

use redchats_protocol::{Message, SessionItem};

use crate::session::SessionService;

/// Thread lifecycle over a [`SessionService`]; see module docs.
#[derive(Debug, Clone, Default)]
pub struct ThreadManager {
    session_service: SessionService,
}

impl ThreadManager {
    /// A manager over a fresh, empty session service.
    pub fn new() -> Self {
        Self::default()
    }

    /// A manager over an existing session service.
    pub fn from_session_service(session_service: SessionService) -> Self {
        Self { session_service }
    }

    /// The wrapped session service (read-only).
    pub fn session_service(&self) -> &SessionService {
        &self.session_service
    }

    /// The wrapped session service (mutable), for operations beyond
    /// thread lifecycle such as appending messages or beginning a
    /// turn through the same underlying `EngineState`.
    pub fn session_service_mut(&mut self) -> &mut SessionService {
        &mut self.session_service
    }

    /// Consume the manager, returning the wrapped session service
    /// (with all threads/messages intact).
    pub fn into_session_service(self) -> SessionService {
        self.session_service
    }

    /// Create a thread; see [`SessionService::create`].
    pub fn create(
        &mut self,
        title: &str,
        now_label: &str,
        root: Option<&str>,
    ) -> SessionItem {
        self.session_service.create(title, now_label, root)
    }

    /// All threads, newest-first; see [`SessionService::list`].
    pub fn list(&self) -> Vec<SessionItem> {
        self.session_service.list()
    }

    /// Archive a thread (removes it and its messages); see
    /// [`SessionService::archive`].
    pub fn archive(&mut self, thread_id: &str) -> bool {
        self.session_service.archive(thread_id)
    }

    /// Fork a thread; see [`SessionService::fork`].
    pub fn fork(&mut self, thread_id: &str) -> Option<SessionItem> {
        self.session_service.fork(thread_id)
    }

    /// Messages of a thread; see [`SessionService::messages`].
    pub fn messages(&self, thread_id: &str) -> Vec<Message> {
        self.session_service.messages(thread_id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn create_list_fork_archive_delegate_to_the_session_service() {
        let mut manager = ThreadManager::new();

        let source = manager.create("Design doc", "now", Some("/work/nsx"));
        assert_eq!(source.id, "new-chat-1");
        assert!(
            manager
                .session_service_mut()
                .append_user(&source.id, "one", "now")
        );

        // list() sees exactly the service's threads.
        assert_eq!(manager.list(), manager.session_service().list());
        assert_eq!(manager.list().len(), 1);

        // fork() through the manager lands in the same store, first.
        let forked = manager.fork(&source.id).expect("known thread forks");
        assert_eq!(forked.title, "Copy of Design doc");
        assert_eq!(forked.root.as_deref(), Some("/work/nsx"));
        assert_eq!(manager.list()[0].id, forked.id);
        assert_eq!(manager.messages(&forked.id), manager.messages(&source.id));
        assert!(manager.fork("missing").is_none());

        // archive() removes the thread and its messages.
        assert!(manager.archive(&source.id));
        assert_eq!(
            manager
                .list()
                .iter()
                .map(|s| s.id.as_str())
                .collect::<Vec<_>>(),
            [forked.id.as_str()]
        );
        assert!(!manager.archive(&source.id));
        assert!(manager.messages(&source.id).is_empty());
    }

    #[test]
    fn from_and_into_session_service_preserve_the_threads() {
        let mut service = SessionService::new();
        let existing = service.create("Carried over", "now", None);
        assert!(service.append_user(&existing.id, "kept", "now"));

        let manager = ThreadManager::from_session_service(service);
        assert_eq!(manager.list().len(), 1);
        assert_eq!(manager.messages(&existing.id).len(), 1);

        let service_back = manager.into_session_service();
        assert_eq!(service_back.list().len(), 1);
        assert_eq!(service_back.messages(&existing.id).len(), 1);
    }
}
