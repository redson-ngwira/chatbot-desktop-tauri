//! Bounded run registry + job records (RP-U5/F18-T1; S2-13 host half):
//! runs keyed by run id (cap 8), each with ticket-keyed jobs (cap 10,
//! per-job `Arc<AtomicBool>`). Settlement (S2-9..11): stop is a
//! *request* — jobs cancel, the record stays until every job settles
//! and `settle_run` removes it; drains never cancel; crashes settle
//! synthetically. In-memory + parent-link sidecar only (subagents);
//! the rusqlite-first experiment (RP-U5) is separate, no new deps.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

mod settle;

pub const RUN_REGISTRY_CAP: usize = 8;
pub const JOB_CAP_PER_RUN: usize = 10;

/// Wall-clock millis for `startedAtMs` records (additive live
/// projection; never a persisted ordering key).
fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}
/// Consecutive-wake budget (S2-9; the session loop owns the counter).
pub const SETTLED_WAKE_BUDGET: usize = 3;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum RunState {
    #[default]
    Running,
    Stopping,
}
impl RunState {
    pub fn wire_name(&self) -> &'static str {
        match self {
            Self::Running => "running",
            Self::Stopping => "stopping",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum JobState {
    Running,
    Stopping,
    Completed,
    Failed,
}
impl JobState {
    pub fn wire_name(&self) -> &'static str {
        match self {
            Self::Running => "running",
            Self::Stopping => "stopping",
            Self::Completed => "completed",
            Self::Failed => "failed",
        }
    }
    pub fn is_terminal(&self) -> bool {
        matches!(self, Self::Completed | Self::Failed)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum JobOutcome {
    Completed,
    Failed,
}

/// One background job inside a run; workers hold its cancel clone.
#[derive(Debug, Clone)]
pub struct JobRecord {
    pub id: String,
    pub kind: String,
    pub label: String,
    pub state: JobState,
    pub reported: bool,
    /// Additive live-projection stamp (T-10 elapsed ticking); the
    /// registry retains no output tail, so `outputTail` stays absent.
    pub started_at_ms: Option<u64>,
    cancel: Arc<AtomicBool>,
}
impl Default for JobRecord {
    fn default() -> Self {
        Self {
            id: String::new(),
            kind: String::new(),
            label: String::new(),
            state: JobState::Running,
            reported: false,
            started_at_ms: None,
            cancel: Arc::new(AtomicBool::new(false)),
        }
    }
}
impl JobRecord {
    pub fn new(id: impl Into<String>, kind: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            kind: kind.into(),
            label: label.into(),
            started_at_ms: Some(now_ms()),
            ..Self::default()
        }
    }
    pub fn cancel_flag(&self) -> Arc<AtomicBool> {
        self.cancel.clone()
    }
    fn request_cancel(&mut self) {
        if self.state == JobState::Running {
            self.state = JobState::Stopping;
        }
        self.cancel.store(true, Ordering::Relaxed);
    }
}

/// One registered run. `depth_floor` is durable & monotone (S2-12).
#[derive(Debug, Clone, Default)]
pub struct RunRecord {
    pub run_id: String,
    pub task_id: Option<String>,
    pub parent_run_id: Option<String>,
    pub parent_task_id: Option<String>,
    /// Additive live-projection stamp (T-09 roster elapsed); stamped
    /// at construction or on registration when still absent.
    pub started_at_ms: Option<u64>,
    pub root: PathBuf,
    pub worktree_path: Option<PathBuf>,
    pub branch: Option<String>,
    pub base_sha: Option<String>,
    pub state: RunState,
    pub depth_floor: u32,
    pub jobs: BTreeMap<String, JobRecord>,
}
impl RunRecord {
    pub fn new(run_id: impl Into<String>, root: impl Into<PathBuf>) -> Self {
        Self {
            run_id: run_id.into(),
            root: root.into(),
            started_at_ms: Some(now_ms()),
            ..Self::default()
        }
    }
    pub fn pending_jobs(&self) -> Vec<String> {
        self.jobs
            .values()
            .filter(|j| !j.state.is_terminal())
            .map(|j| j.id.clone())
            .collect()
    }
}

/// Stop verdict (S2-11): requested ≠ stopped — stopped only at settle.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StopRequest {
    Requested { pending_jobs: Vec<String> },
    AlreadyFinished,
}
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RegistryError {
    RegistryFull { cap: usize },
    DuplicateRun(String),
    UnknownRun(String),
    DuplicateJob { run_id: String, job_id: String },
    UnknownJob { run_id: String, job_id: String },
    JobCapExceeded { run_id: String, cap: usize },
    AlreadySettled { run_id: String, job_id: String },
    JobsStillRunning(Vec<String>),
    DepthOverflow(String),
}
impl std::fmt::Display for RegistryError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{self:?}")
    }
}
impl std::error::Error for RegistryError {}

/// Bounded registry keyed by run id (BTreeMap: stable roster order).
#[derive(Debug, Default)]
pub struct RunRegistry {
    runs: BTreeMap<String, RunRecord>,
}

impl RunRegistry {
    pub fn new() -> Self {
        Self::default()
    }
    pub fn len(&self) -> usize {
        self.runs.len()
    }
    pub fn is_empty(&self) -> bool {
        self.runs.is_empty()
    }
    pub fn contains(&self, run_id: &str) -> bool {
        self.runs.contains_key(run_id)
    }
    pub fn get(&self, run_id: &str) -> Option<&RunRecord> {
        self.runs.get(run_id)
    }
    pub fn get_mut(&mut self, run_id: &str) -> Option<&mut RunRecord> {
        self.runs.get_mut(run_id)
    }
    pub fn list(&self) -> Vec<&RunRecord> {
        self.runs.values().collect()
    }

    /// Register a run; refuses duplicates and beyond the cap.
    pub fn register(&mut self, mut record: RunRecord) -> Result<(), RegistryError> {
        if record.started_at_ms.is_none() {
            record.started_at_ms = Some(now_ms());
        }
        if self.runs.contains_key(&record.run_id) {
            return Err(RegistryError::DuplicateRun(record.run_id));
        }
        if self.runs.len() >= RUN_REGISTRY_CAP {
            return Err(RegistryError::RegistryFull {
                cap: RUN_REGISTRY_CAP,
            });
        }
        self.runs.insert(record.run_id.clone(), record);
        Ok(())
    }
    /// Rollback primitive for uncommitted reservations only; settled
    /// removal goes through `settle_run`/`settle_crashed`.
    pub fn remove_quiet(&mut self, run_id: &str) -> bool {
        self.runs.remove(run_id).is_some()
    }

    /// Add a job (cap per run); returns its cancel-flag clone.
    pub fn add_job(
        &mut self,
        run_id: &str,
        mut job: JobRecord,
    ) -> Result<Arc<AtomicBool>, RegistryError> {
        if job.started_at_ms.is_none() {
            job.started_at_ms = Some(now_ms());
        }
        let run = self
            .runs
            .get_mut(run_id)
            .ok_or_else(|| RegistryError::UnknownRun(run_id.into()))?;
        if run.jobs.contains_key(&job.id) {
            return Err(RegistryError::DuplicateJob {
                run_id: run_id.into(),
                job_id: job.id,
            });
        }
        if run.jobs.len() >= JOB_CAP_PER_RUN {
            return Err(RegistryError::JobCapExceeded {
                run_id: run_id.into(),
                cap: JOB_CAP_PER_RUN,
            });
        }
        let flag = job.cancel_flag();
        run.jobs.insert(job.id.clone(), job);
        Ok(flag)
    }
}

#[cfg(test)]
mod tests;
