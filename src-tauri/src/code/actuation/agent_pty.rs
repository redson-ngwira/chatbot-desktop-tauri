//! RP-U12 agent persistent PTY (eng-11 pattern 4): a SEPARATE
//! store from the user terminal registry — `kind=AgentPty`, owner
//! `(account, project, run)`, Rust-minted id+generation, fixed
//! 120×40 (no model resize), retained transcript ≠ consumed
//! offset with newest-relative paging, interrupt-foreground ≠
//! awaited close, and readiness reasons `timeout|inferred_idle`
//! that are never claimed as exit. The model reaches this ONLY
//! via ticketed tools (bridge B-U3); `terminal_write` stays
//! user-only and is never called here. The real backend reuses
//! the terminal module's public spawn API (`spawn_pty` +
//! `select_shell_from_env`) — no `terminal/**` edit was needed.

use super::ActuationError;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::path::PathBuf;

mod backend;
mod readiness;

pub use backend::RealAgentPtyBackend;
pub use readiness::{assess_readiness, confirm_dev_server_url, dev_server_url_candidates};

/// Fixed agent size (eng-11): deterministic width, no model resize.
pub const AGENT_PTY_COLS: u16 = 120;
pub const AGENT_PTY_ROWS: u16 = 40;
/// Retained transcript tail cap per agent PTY (bytes).
pub const AGENT_PTY_RETAINED_BYTES: usize = 256 * 1024;
/// Silence at/above this after output reads as inferred idle.
pub const AGENT_PTY_IDLE_MS: u64 = 500;

/// Session ref (bridge B-U3 mirror): minted id+generation bound
/// to `(account, project, run)`; cols/rows are the fixed size.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentPtyRef {
    pub id: String,
    pub generation: u64,
    pub account: String,
    pub project: String,
    pub run: String,
    pub cols: u16,
    pub rows: u16,
}

/// Readiness reason (DeepSeek shape): the ONLY two reasons a
/// persistent PTY may report as "ready"; exit is never inferred.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReadinessReason {
    Timeout,
    InferredIdle,
}

/// Readiness verdict for one agent PTY.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "state")]
pub enum AgentPtyReadiness {
    Ready { reason: ReadinessReason },
    Busy,
    Exited { exit_code: Option<i32> },
}

/// Interrupt outcome: foreground interrupted, session still open.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum InterruptOutcome {
    ForegroundInterrupted,
}

/// One newest-relative page of retained output.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageWindow {
    pub text: String,
    /// Absolute byte offset of `text` start in the full stream.
    pub from_offset: u64,
    pub to_offset: u64,
    /// True when older bytes were trimmed/consumed past.
    pub truncated_before: bool,
}

/// Snapshot of one agent PTY (list/info surfaces).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentPtyInfo {
    pub session: AgentPtyRef,
    pub readiness: Option<ReadinessReason>,
    pub exited: bool,
    pub retained_bytes: usize,
    pub consumed_offset: u64,
}

/// Backend handle seam: real PTY or scripted fake (tests).
pub trait AgentPtyHandle: Send {
    fn write(&mut self, bytes: &[u8]) -> Result<(), String>;
    /// Drain currently-available output without blocking.
    fn poll_output(&mut self) -> Vec<u8>;
    /// `Some(Some(code))` once the child really exited.
    fn try_wait(&mut self) -> Option<Option<i32>>;
    /// Ctrl-C to the foreground group; the session stays open.
    fn interrupt_foreground(&mut self) -> Result<(), String>;
    /// Awaited close: terminate and reap; returns exit code if known.
    fn close(&mut self) -> Result<Option<i32>, String>;
}

/// Backend factory seam (fixed size is enforced by the store,
/// never by the model or the backend caller).
pub trait AgentPtyBackend {
    fn spawn(&self, cwd: &std::path::Path) -> Result<Box<dyn AgentPtyHandle>, String>;
}

struct Entry {
    session: AgentPtyRef,
    handle: Option<Box<dyn AgentPtyHandle>>,
    retained: VecDeque<u8>,
    /// Absolute offset of retained[0] in the full stream.
    retained_start: u64,
    consumed: u64,
    last_activity_ms: u64,
    exited: Option<Option<i32>>,
}

/// Separate agent-PTY store (never the user `TerminalRegistry`).
#[derive(Default)]
pub struct AgentPtyStore {
    entries: std::collections::HashMap<String, Entry>,
    next_generation: u64,
}

impl AgentPtyStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }
    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    /// Reserve-then-spawn open: the entry is published only after
    /// spawn succeeds; a spawn failure rolls the reservation back
    /// (no owner-without-process entry is ever observable).
    pub fn open(
        &mut self,
        backend: &dyn AgentPtyBackend,
        account: &str,
        project: PathBuf,
        run: &str,
        now_ms: u64,
    ) -> Result<AgentPtyRef, ActuationError> {
        self.next_generation += 1;
        let generation = self.next_generation;
        let digest = redchats_code_core::paths::scope_digest(account, &project);
        let id = format!("agentpty-{generation}-{}", &digest[..16]);
        let session = AgentPtyRef {
            id: id.clone(),
            generation,
            account: account.to_owned(),
            project: project.to_string_lossy().into_owned(),
            run: run.to_owned(),
            cols: AGENT_PTY_COLS,
            rows: AGENT_PTY_ROWS,
        };
        let pending = Entry {
            session: session.clone(),
            handle: None,
            retained: VecDeque::new(),
            retained_start: 0,
            consumed: 0,
            last_activity_ms: now_ms,
            exited: None,
        };
        self.entries.insert(id.clone(), pending);
        match backend.spawn(&project) {
            Ok(handle) => {
                if let Some(entry) = self.entries.get_mut(&id) {
                    entry.handle = Some(handle);
                }
                Ok(session)
            }
            Err(reason) => {
                self.entries.remove(&id); // rollback: no half-open entry
                Err(ActuationError::Backend { reason })
            }
        }
    }

    fn entry_mut(&mut self, session: &AgentPtyRef) -> Result<&mut Entry, ActuationError> {
        let entry = self
            .entries
            .get_mut(&session.id)
            .ok_or(ActuationError::NotFound)?;
        if entry.session.account != session.account
            || entry.session.project != session.project
            || entry.session.run != session.run
            || entry.session.generation != session.generation
        {
            return Err(ActuationError::ForeignRun);
        }
        Ok(entry)
    }
    fn entry(&self, session: &AgentPtyRef) -> Result<&Entry, ActuationError> {
        let entry = self
            .entries
            .get(&session.id)
            .ok_or(ActuationError::NotFound)?;
        if entry.session.account != session.account
            || entry.session.project != session.project
            || entry.session.run != session.run
            || entry.session.generation != session.generation
        {
            return Err(ActuationError::ForeignRun);
        }
        Ok(entry)
    }

    fn drain(entry: &mut Entry, now_ms: u64) {
        let Some(handle) = entry.handle.as_mut() else {
            return;
        };
        let chunk = handle.poll_output();
        if !chunk.is_empty() {
            entry.last_activity_ms = now_ms;
            entry.retained.extend(chunk.iter().copied());
            while entry.retained.len() > AGENT_PTY_RETAINED_BYTES {
                entry.retained.pop_front();
                entry.retained_start += 1;
            }
        }
        if entry.exited.is_none()
            && let Some(code) = handle.try_wait()
        {
            entry.exited = Some(code);
        }
    }

    /// Resize is refused by construction: the size is fixed at
    /// spawn and no model resize surface exists (eng-11).
    pub fn resize(
        &self,
        _session: &AgentPtyRef,
        _cols: u16,
        _rows: u16,
    ) -> Result<(), ActuationError> {
        Err(ActuationError::Refused {
            reason: format!(
                "agent PTY size is fixed at {AGENT_PTY_COLS}x{AGENT_PTY_ROWS}; model resize refused"
            ),
        })
    }

    /// Ticketed send: bytes go to the agent PTY only (the model
    /// never reaches `terminal_write`); a missing line ending is
    /// completed with CR so REPL/dev-server input is one line.
    pub fn send(
        &mut self,
        session: &AgentPtyRef,
        input: &str,
        now_ms: u64,
    ) -> Result<usize, ActuationError> {
        let entry = self.entry_mut(session)?;
        Self::drain(entry, now_ms);
        if entry.exited.is_some() {
            return Err(ActuationError::Backend {
                reason: "agent PTY already exited".into(),
            });
        }
        let mut bytes = input.as_bytes().to_vec();
        if !bytes.ends_with(b"\n") && !bytes.ends_with(b"\r") {
            bytes.push(b'\r');
        }
        let n = bytes.len();
        entry
            .handle
            .as_mut()
            .ok_or_else(|| ActuationError::Backend {
                reason: "agent PTY has no live handle".into(),
            })?
            .write(&bytes)
            .map_err(|reason| ActuationError::Backend { reason })?;
        entry.last_activity_ms = now_ms;
        Ok(n)
    }

    /// Retained ≠ consumed: returns output since the consumed
    /// offset and advances it; retained keeps the full tail.
    pub fn read_new(
        &mut self,
        session: &AgentPtyRef,
        now_ms: u64,
    ) -> Result<PageWindow, ActuationError> {
        let entry = self.entry_mut(session)?;
        Self::drain(entry, now_ms);
        let end = entry.retained_start + entry.retained.len() as u64;
        let from = entry.consumed.max(entry.retained_start);
        let truncated = entry.consumed < entry.retained_start;
        let skip = (from - entry.retained_start) as usize;
        let bytes: Vec<u8> = entry.retained.iter().skip(skip).copied().collect();
        entry.consumed = end;
        Ok(PageWindow {
            text: String::from_utf8_lossy(&bytes).into_owned(),
            from_offset: from,
            to_offset: end,
            truncated_before: truncated,
        })
    }

    /// Newest-relative page over the RETAINED tail (last
    /// `max_lines` lines), independent of the consumed offset.
    pub fn read_page(
        &mut self,
        session: &AgentPtyRef,
        max_lines: usize,
        now_ms: u64,
    ) -> Result<PageWindow, ActuationError> {
        let entry = self.entry_mut(session)?;
        Self::drain(entry, now_ms);
        let end = entry.retained_start + entry.retained.len() as u64;
        let all: Vec<u8> = entry.retained.iter().copied().collect();
        let text_all = String::from_utf8_lossy(&all).into_owned();
        let lines: Vec<&str> = text_all.split('\n').collect();
        let take = max_lines.max(1).min(lines.len());
        let page = lines[lines.len() - take..].join("\n");
        let from = end - page.len() as u64;
        Ok(PageWindow {
            truncated_before: from > entry.retained_start,
            from_offset: from,
            to_offset: end,
            text: page,
        })
    }

    /// Readiness with typed reason; exits come only from try_wait.
    pub fn readiness(
        &mut self,
        session: &AgentPtyRef,
        prompt_marker: Option<&str>,
        now_ms: u64,
        deadline_exceeded: bool,
    ) -> Result<AgentPtyReadiness, ActuationError> {
        let entry = self.entry_mut(session)?;
        Self::drain(entry, now_ms);
        let tail_bytes: Vec<u8> = entry.retained.iter().copied().collect();
        let tail = String::from_utf8_lossy(&tail_bytes).into_owned();
        let idle = now_ms.saturating_sub(entry.last_activity_ms);
        Ok(assess_readiness(
            entry.exited,
            &tail,
            prompt_marker,
            idle,
            deadline_exceeded,
        ))
    }

    /// Interrupt the foreground process (^C); session stays open.
    /// Distinct from `close` (awaited termination + removal).
    pub fn interrupt(
        &mut self,
        session: &AgentPtyRef,
        now_ms: u64,
    ) -> Result<InterruptOutcome, ActuationError> {
        let entry = self.entry_mut(session)?;
        Self::drain(entry, now_ms);
        entry
            .handle
            .as_mut()
            .ok_or_else(|| ActuationError::Backend {
                reason: "agent PTY has no live handle".into(),
            })?
            .interrupt_foreground()
            .map_err(|reason| ActuationError::Backend { reason })?;
        entry.last_activity_ms = now_ms;
        Ok(InterruptOutcome::ForegroundInterrupted)
    }

    /// Awaited close: terminate, reap, remove the entry. Returns
    /// the reaped exit code when the backend reports one.
    pub fn close(&mut self, session: &AgentPtyRef) -> Result<Option<i32>, ActuationError> {
        let mut entry = self
            .entries
            .remove(&session.id)
            .ok_or(ActuationError::NotFound)?;
        // Foreign-run check on the removed entry before any signal.
        if entry.session.account != session.account
            || entry.session.project != session.project
            || entry.session.run != session.run
            || entry.session.generation != session.generation
        {
            self.entries.insert(session.id.clone(), entry);
            return Err(ActuationError::ForeignRun);
        }
        match entry.handle.as_mut() {
            Some(handle) => handle
                .close()
                .map_err(|reason| ActuationError::Backend { reason }),
            None => Ok(entry.exited.flatten()),
        }
    }

    /// Info snapshot (polls once; readiness without a deadline).
    pub fn info(
        &mut self,
        session: &AgentPtyRef,
        prompt_marker: Option<&str>,
        now_ms: u64,
    ) -> Result<AgentPtyInfo, ActuationError> {
        let readiness = self.readiness(session, prompt_marker, now_ms, false)?;
        let entry = self.entry(session)?;
        let (reason, exited) = match &readiness {
            AgentPtyReadiness::Ready { reason } => (Some(*reason), false),
            AgentPtyReadiness::Exited { .. } => (None, true),
            AgentPtyReadiness::Busy => (None, false),
        };
        Ok(AgentPtyInfo {
            session: entry.session.clone(),
            readiness: reason,
            exited,
            retained_bytes: entry.retained.len(),
            consumed_offset: entry.consumed,
        })
    }
}

#[cfg(test)]
mod tests;
