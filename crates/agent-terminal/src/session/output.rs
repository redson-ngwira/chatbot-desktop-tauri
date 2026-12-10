use super::SessionError;
use super::registry::{SessionHandle, TerminalRegistry};
use super::types::{OutputBatch, SessionId, SessionInfo};
use std::path::Path;
use std::sync::Arc;

impl TerminalRegistry {
    pub(super) fn scoped_handles(&self, owner: &str, project: &Path) -> Vec<Arc<SessionHandle>> {
        let inner = self.lock_inner();
        inner
            .sessions
            .values()
            .filter(|h| h.id.owner == owner && h.id.project == project)
            .cloned()
            .collect()
    }
    /// List the caller's sessions for one project (foreign scopes
    /// list nothing — existence is never leaked across owners).
    pub fn list(&self, owner: &str, project: &Path) -> Vec<SessionInfo> {
        self.scoped_handles(owner, project)
            .iter()
            .map(|h| h.info())
            .collect()
    }
    /// Hide without closing (tab/scope detach): PTY keeps running and
    /// forwarding; the session persists hidden (eng-11 lesson).
    pub fn hide(&self, owner: &str, project: &Path) -> Vec<SessionId> {
        self.set_visible(owner, project, false)
    }
    /// Show again: caller re-fits via [`TerminalRegistry::resize`].
    pub fn show(&self, owner: &str, project: &Path) -> Vec<SessionId> {
        self.set_visible(owner, project, true)
    }
    fn set_visible(&self, owner: &str, project: &Path, visible: bool) -> Vec<SessionId> {
        let handles = self.scoped_handles(owner, project);
        let mut ids = Vec::new();
        for handle in &handles {
            handle
                .shared
                .lock()
                .expect("terminal session lock poisoned")
                .visible = visible;
            ids.push(handle.id.clone());
        }
        ids
    }
    /// Drain up to `max_chunks` queued progress chunks (slow-consumer
    /// safe: the queue drops oldest, the PTY never blocks).
    pub fn poll_output(
        &self,
        owner: &str,
        id: &SessionId,
        max_chunks: usize,
    ) -> Result<OutputBatch, SessionError> {
        let handle = self.resolve_scoped(owner, id)?;
        let mut shared = handle
            .shared
            .lock()
            .expect("terminal session lock poisoned");
        let take = max_chunks.min(shared.queue.len());
        let chunks: Vec<Vec<u8>> = shared.queue.drain(..take).collect();
        Ok(OutputBatch {
            chunks,
            dropped_progress_chunks: shared.dropped_progress_chunks,
            transcript_omitted_bytes: shared.transcript_omitted_bytes,
            reader_done: shared.reader_done,
            phase: shared.phase.view(),
        })
    }
    /// Retained transcript tail (≤1 MiB) for reattach replay (F11).
    pub fn transcript(&self, owner: &str, id: &SessionId) -> Result<Vec<u8>, SessionError> {
        let handle = self.resolve_scoped(owner, id)?;
        let shared = handle
            .shared
            .lock()
            .expect("terminal session lock poisoned");
        Ok(shared.transcript.iter().copied().collect())
    }
}
