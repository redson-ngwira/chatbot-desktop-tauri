use super::{MAX_TRANSCRIPT_BYTES, PROGRESS_QUEUE_CAP, SessionError};
use redchats_code_core::paths::scope_digest;
use std::collections::VecDeque;
use std::path::{Path, PathBuf};

const HASH_PREFIX_LEN: usize = 16;

#[derive(Debug, Clone)]
pub(super) enum Phase {
    Alive,
    Draining,
    Exited {
        exit_code: Option<u32>,
        signal: Option<String>,
    },
    Closed,
}
impl Phase {
    pub(super) fn view(&self) -> PhaseView {
        match self {
            Phase::Alive => PhaseView::Alive,
            Phase::Draining => PhaseView::Draining,
            Phase::Exited { exit_code, signal } => PhaseView::Exited {
                exit_code: *exit_code,
                signal: signal.clone(),
            },
            Phase::Closed => PhaseView::Closed,
        }
    }
    pub(super) fn is_finished(&self) -> bool {
        matches!(self, Phase::Exited { .. } | Phase::Closed)
    }
}

/// Mutable per-session shared state (reader/waiter threads + callers).
#[derive(Debug)]
pub(super) struct Shared {
    pub(super) phase: Phase,
    pub(super) visible: bool,
    pub(super) reader_done: bool,
    pub(super) cols: u16,
    pub(super) rows: u16,
    pub(super) transcript: VecDeque<u8>,
    pub(super) transcript_omitted_bytes: u64,
    pub(super) queue: VecDeque<Vec<u8>>,
    pub(super) dropped_progress_chunks: u64,
}
impl Shared {
    pub(super) fn new(cols: u16, rows: u16) -> Self {
        Self {
            phase: Phase::Alive,
            visible: true,
            reader_done: false,
            cols,
            rows,
            transcript: VecDeque::new(),
            transcript_omitted_bytes: 0,
            queue: VecDeque::new(),
            dropped_progress_chunks: 0,
        }
    }
    /// Append to the retained transcript (tail kept, omissions counted).
    pub(super) fn append_transcript(&mut self, bytes: &[u8]) {
        self.transcript.extend(bytes.iter().copied());
        while self.transcript.len() > MAX_TRANSCRIPT_BYTES {
            self.transcript.pop_front();
            self.transcript_omitted_bytes += 1;
        }
    }
    /// Push one progress chunk; at cap the oldest drops (RP-F5) so a
    /// slow consumer can never block the PTY reader or the process.
    pub(super) fn push_output(&mut self, chunk: Vec<u8>) {
        if self.queue.len() >= PROGRESS_QUEUE_CAP {
            self.queue.pop_front();
            self.dropped_progress_chunks += 1;
        }
        self.queue.push_back(chunk);
    }
}

/// Owner-scoped session identity (RP-F9a). Minted by the host only;
/// model surfaces never see a constructor path to one.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct SessionId {
    pub owner: String,
    pub project: PathBuf,
    pub generation: u64,
}
impl SessionId {
    /// Opaque wire form: `term-<generation>-<digest16>`, where the
    /// digest prefix binds the id to `(owner, project)` via code-core
    /// `scope_digest` (a naming digest, never content CAS — RP-J3).
    pub fn wire(&self) -> String {
        let digest = scope_digest(&self.owner, &self.project);
        format!("term-{}-{}", self.generation, &digest[..HASH_PREFIX_LEN])
    }
}

/// Parse a wire id and verify its digest prefix against the caller's
/// `(owner, project)` — a foreign id is refused before any lookup.
pub fn parse_wire(owner: &str, project: &Path, wire: &str) -> Result<SessionId, SessionError> {
    let malformed = || SessionError::MalformedId(wire.to_owned());
    let rest = wire.strip_prefix("term-").ok_or_else(malformed)?;
    let (gen_text, hash) = rest.split_once('-').ok_or_else(malformed)?;
    let generation: u64 = gen_text.parse().map_err(|_| malformed())?;
    if hash.len() != HASH_PREFIX_LEN
        || !hash
            .chars()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
    {
        return Err(malformed());
    }
    let expected = scope_digest(owner, project);
    if !expected[..HASH_PREFIX_LEN].eq(hash) {
        return Err(SessionError::Foreign);
    }
    Ok(SessionId {
        owner: owner.to_owned(),
        project: project.to_path_buf(),
        generation,
    })
}

/// Lifecycle phase of one session.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PhaseView {
    Alive,
    Draining,
    Exited {
        exit_code: Option<u32>,
        signal: Option<String>,
    },
    Closed,
}

/// Public snapshot of one session (list results, RP-F9a).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SessionInfo {
    pub id: SessionId,
    pub wire_id: String,
    pub shell_id: String,
    pub shell_path: PathBuf,
    pub phase: PhaseView,
    pub visible: bool,
    pub cols: u16,
    pub rows: u16,
    pub transcript_bytes: usize,
    pub dropped_progress_chunks: u64,
}

/// One drained batch of PTY output.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OutputBatch {
    pub chunks: Vec<Vec<u8>>,
    pub dropped_progress_chunks: u64,
    pub transcript_omitted_bytes: u64,
    pub reader_done: bool,
    pub phase: PhaseView,
}

/// Outcome of the close protocol for one session.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CloseOutcome {
    /// First close: graceful signal sent, session still listed.
    Draining,
    /// Second close while draining: force signal, entry removed.
    Forced,
    /// Session had already exited; entry removed.
    RemovedAfterExit,
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn progress_queue_and_transcript_caps() {
        let mut shared = Shared::new(80, 24);
        for i in 0..(PROGRESS_QUEUE_CAP + 72) {
            shared.push_output(vec![(i % 251) as u8]);
        }
        assert_eq!(shared.queue.len(), PROGRESS_QUEUE_CAP);
        assert_eq!(shared.dropped_progress_chunks, 72);
        assert_eq!(shared.queue.front().unwrap(), &vec![72u8]);
        let mut shared = Shared::new(80, 24);
        shared.append_transcript(&vec![b'a'; MAX_TRANSCRIPT_BYTES]);
        shared.append_transcript(b"tail");
        assert_eq!(shared.transcript.len(), MAX_TRANSCRIPT_BYTES);
        assert_eq!(shared.transcript_omitted_bytes, 4);
        assert!(
            shared
                .transcript
                .iter()
                .copied()
                .collect::<Vec<u8>>()
                .ends_with(b"tail")
        );
    }
}
