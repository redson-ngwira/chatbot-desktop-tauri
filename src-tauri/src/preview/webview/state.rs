use crate::preview::{BlockedReason, PreviewError};
use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

/// Bounded pane-event queue (RP-F5 progress cap; drop-oldest).
const EVENT_CAP: usize = 128;

/// One queued pane event (locked-origin address is safe: blocked
/// events carry a category only, never the attempted URL).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PreviewEvent {
    Loaded { address: String },
    Blocked { reason: BlockedReason },
    Title { title: String },
    Closed,
}
/// Pane-visible lifecycle snapshot (poll model for the sibling bridge).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PreviewPhase {
    Loading,
    Loaded,
    Blocked,
}
#[derive(Debug, Clone, PartialEq)]
pub struct PreviewStatusDto {
    pub id: String,
    pub phase: PreviewPhase,
    pub origin: String,
    pub address: Option<String>,
    pub title: Option<String>,
    pub blocked_reason: Option<BlockedReason>,
    pub host_width: Option<f64>,
    pub host_height: Option<f64>,
}

#[derive(Debug)]
pub(super) struct PreviewState {
    pub(super) phase: PreviewPhase,
    pub(super) address: Option<String>,
    pub(super) title: Option<String>,
    pub(super) blocked_reason: Option<BlockedReason>,
    pub(super) events: VecDeque<PreviewEvent>,
}
impl PreviewState {
    pub(super) fn new() -> Self {
        Self {
            phase: PreviewPhase::Loading,
            address: None,
            title: None,
            blocked_reason: None,
            events: VecDeque::new(),
        }
    }
    pub(super) fn push(&mut self, event: PreviewEvent) {
        if self.events.len() >= EVENT_CAP {
            self.events.pop_front();
        }
        self.events.push_back(event);
    }
    pub(super) fn blocked(&mut self, reason: BlockedReason) {
        self.phase = PreviewPhase::Blocked;
        self.blocked_reason = Some(reason);
        self.push(PreviewEvent::Blocked { reason });
    }
}

pub(super) struct PreviewSession {
    pub(super) id: String,
    pub(super) owner: String,
    pub(super) project: PathBuf,
    pub(super) origin: String,
    pub(super) window: tauri::WebviewWindow,
    pub(super) state: Arc<Mutex<PreviewState>>,
}

/// Single-preview store (eng-12a: opening again destroys the old one).
#[derive(Default)]
pub struct PreviewStore {
    pub(super) session: Mutex<Option<Arc<PreviewSession>>>,
}
impl PreviewStore {
    pub fn new() -> Self {
        Self::default()
    }
    pub(super) fn session_for(
        &self,
        owner: &str,
        project: &Path,
    ) -> Result<Arc<PreviewSession>, PreviewError> {
        let session = self
            .session
            .lock()
            .expect("preview store lock poisoned")
            .as_ref()
            .ok_or(PreviewError::NoSession)?
            .clone();
        if session.owner != owner || session.project != project {
            return Err(PreviewError::ForeignScope);
        }
        Ok(session)
    }
    pub(super) fn take(&self) -> Option<Arc<PreviewSession>> {
        self.session
            .lock()
            .expect("preview store lock poisoned")
            .take()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn event_queue_drops_oldest_at_cap() {
        let mut state = PreviewState::new();
        for i in 0..(EVENT_CAP + 5) {
            state.push(PreviewEvent::Title {
                title: format!("t{i}"),
            });
        }
        assert_eq!(state.events.len(), EVENT_CAP);
        assert_eq!(
            state.events.front(),
            Some(&PreviewEvent::Title {
                title: "t5".to_owned()
            })
        );
    }
}
