use super::SessionError;
use super::registry::{SessionHandle, TerminalRegistry};
use super::types::{CloseOutcome, Phase, SessionId};
use std::sync::Arc;

impl TerminalRegistry {
    /// Close protocol (RP-F10 adaptation): first close drains
    /// (graceful signal, `Draining`), second close forces (force
    /// signal, entry removed); an already-exited session is removed.
    pub fn close(&self, owner: &str, id: &SessionId) -> Result<CloseOutcome, SessionError> {
        let handle = self.resolve_scoped(owner, id)?;
        let was_alive = {
            let mut shared = handle
                .shared
                .lock()
                .expect("terminal session lock poisoned");
            match &shared.phase {
                Phase::Exited { .. } | Phase::Closed => {
                    drop(shared);
                    self.lock_inner().sessions.remove(id);
                    return Ok(CloseOutcome::RemovedAfterExit);
                }
                Phase::Alive => {
                    shared.phase = Phase::Draining;
                    true
                }
                Phase::Draining => {
                    shared.phase = Phase::Closed;
                    false
                }
            }
        };
        if was_alive {
            let _ = handle.process.signal_close();
            Ok(CloseOutcome::Draining)
        } else {
            self.lock_inner().sessions.remove(id);
            handle.process.signal_force();
            Ok(CloseOutcome::Forced)
        }
    }
    /// First window close (RP-F10): fence new starts, drain every
    /// session gracefully outside the registry lock.
    pub fn begin_shutdown(&self) -> Vec<SessionId> {
        let handles: Vec<Arc<SessionHandle>> = {
            let mut inner = self.lock_inner();
            inner.shutting_down = true;
            inner.sessions.values().cloned().collect()
        };
        let mut ids = Vec::new();
        for handle in handles {
            let mut shared = handle
                .shared
                .lock()
                .expect("terminal session lock poisoned");
            if matches!(shared.phase, Phase::Alive) {
                shared.phase = Phase::Draining;
                ids.push(handle.id.clone());
                drop(shared);
                let _ = handle.process.signal_close();
            }
        }
        ids
    }
    /// Second window close (RP-F10): force every session, clear all.
    pub fn force_shutdown(&self) -> Vec<SessionId> {
        let handles: Vec<Arc<SessionHandle>> = {
            let mut inner = self.lock_inner();
            inner.shutting_down = true;
            inner.sessions.drain().map(|(_, h)| h).collect()
        };
        let mut ids = Vec::new();
        for handle in &handles {
            handle
                .shared
                .lock()
                .expect("terminal session lock poisoned")
                .phase = Phase::Closed;
            handle.process.signal_force();
            ids.push(handle.id.clone());
        }
        ids
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::terminal::{MAX_SESSIONS, PhaseView};
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::Duration;

    fn temp_project(tag: &str) -> PathBuf {
        static COUNTER: AtomicU64 = AtomicU64::new(0);
        let n = COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "redchats-terminal-{tag}-{}-{n}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }
    fn wait_for_transcript(
        registry: &TerminalRegistry,
        owner: &str,
        id: &SessionId,
        needle: &[u8],
    ) {
        let deadline = std::time::Instant::now() + Duration::from_secs(5);
        loop {
            let bytes = registry.transcript(owner, id).unwrap_or_default();
            if bytes.windows(needle.len()).any(|w| w == needle) {
                return;
            }
            assert!(
                std::time::Instant::now() < deadline,
                "transcript never showed {needle:?}"
            );
            std::thread::sleep(Duration::from_millis(25));
        }
    }
    #[test]
    #[cfg(unix)]
    fn live_session_write_hide_foreign_and_cap() {
        let project = temp_project("live");
        let registry = TerminalRegistry::new();
        let id = registry.start("acct-1", &project, 80, 24).unwrap();
        registry
            .write("acct-1", &id, b"echo wave3b2-marker\n")
            .unwrap();
        wait_for_transcript(&registry, "acct-1", &id, b"wave3b2-marker");
        assert!(matches!(
            registry.write("acct-2", &id, b"echo pwned\n"),
            Err(SessionError::Foreign)
        ));
        assert_eq!(registry.hide("acct-1", &project), vec![id.clone()]);
        let listed = registry.list("acct-1", &project);
        assert_eq!(listed.len(), 1);
        assert!(!listed[0].visible);
        assert_eq!(listed[0].phase, PhaseView::Alive);
        registry.write("acct-1", &id, b"echo still-live\n").unwrap();
        wait_for_transcript(&registry, "acct-1", &id, b"still-live");
        for _ in 0..(MAX_SESSIONS - 1) {
            registry.start("acct-1", &project, 80, 24).unwrap();
        }
        assert!(matches!(
            registry.start("acct-1", &project, 80, 24),
            Err(SessionError::CapExceeded)
        ));
        let _ = registry.force_shutdown();
        let _ = std::fs::remove_dir_all(&project);
    }
    #[test]
    #[cfg(unix)]
    fn live_close_drains_then_forces() {
        let project = temp_project("close");
        let registry = TerminalRegistry::new();
        let id = registry.start("acct-1", &project, 80, 24).unwrap();
        registry.write("acct-1", &id, b"trap '' HUP\n").unwrap();
        std::thread::sleep(Duration::from_millis(300));
        assert_eq!(
            registry.close("acct-1", &id).unwrap(),
            CloseOutcome::Draining
        );
        let second = registry.close("acct-1", &id).unwrap();
        assert!(
            matches!(
                second,
                CloseOutcome::Forced | CloseOutcome::RemovedAfterExit
            ),
            "{second:?}"
        );
        assert!(registry.list("acct-1", &project).is_empty());
        let _ = std::fs::remove_dir_all(&project);
    }
}
