//! Run-settlement lifecycle (RP-U5/F18-T1; S2-9..11): job settle,
//! stop-is-request, notice drain, whole-run settlement, crash
//! settlement, and the monotone depth floor. Split from
//! `registry.rs` by responsibility; inherent `RunRegistry` impls
//! live here so both files stay within the size budget.

use super::{JobOutcome, JobState, RegistryError, RunRecord, RunRegistry, RunState, StopRequest};
use crate::code::protocol::{JobNoticeDto, SettlementDto};

impl RunRegistry {
    /// Settle one job terminally; already-terminal jobs refuse.
    pub fn settle_job(
        &mut self,
        run_id: &str,
        job_id: &str,
        outcome: JobOutcome,
    ) -> Result<(), RegistryError> {
        let run = self
            .runs
            .get_mut(run_id)
            .ok_or_else(|| RegistryError::UnknownRun(run_id.into()))?;
        let job = run
            .jobs
            .get_mut(job_id)
            .ok_or_else(|| RegistryError::UnknownJob {
                run_id: run_id.into(),
                job_id: job_id.into(),
            })?;
        if job.state.is_terminal() {
            return Err(RegistryError::AlreadySettled {
                run_id: run_id.into(),
                job_id: job_id.into(),
            });
        }
        job.state = match outcome {
            JobOutcome::Completed => JobState::Completed,
            JobOutcome::Failed => JobState::Failed,
        };
        Ok(())
    }
    /// Kill-is-request (S2-11): cancel running jobs, mark stopping.
    /// Never removes the record, never claims stopped.
    pub fn request_stop(&mut self, run_id: &str) -> Result<StopRequest, RegistryError> {
        let run = self
            .runs
            .get_mut(run_id)
            .ok_or_else(|| RegistryError::UnknownRun(run_id.into()))?;
        if run.state == RunState::Stopping && run.pending_jobs().is_empty() {
            return Ok(StopRequest::AlreadyFinished);
        }
        run.state = RunState::Stopping;
        for job in run.jobs.values_mut() {
            job.request_cancel();
        }
        Ok(StopRequest::Requested {
            pending_jobs: run.pending_jobs(),
        })
    }
    /// Drain settled-unreported notices exactly once (S2-9).
    pub fn drain_notices(&mut self, run_id: &str) -> Result<Vec<JobNoticeDto>, RegistryError> {
        let run = self
            .runs
            .get_mut(run_id)
            .ok_or_else(|| RegistryError::UnknownRun(run_id.into()))?;
        let mut out = Vec::new();
        for job in run.jobs.values_mut() {
            if job.state.is_terminal() && !job.reported {
                job.reported = true;
                out.push(JobNoticeDto {
                    job_id: job.id.clone(),
                    run_id: run_id.into(),
                    kind: job.kind.clone(),
                    label: job.label.clone(),
                    state: job.state.wire_name().into(),
                });
            }
        }
        Ok(out)
    }
    /// Remove a fully-settled run; refuses while any job is pending.
    pub fn settle_run(&mut self, run_id: &str) -> Result<SettlementDto, RegistryError> {
        let pending = self
            .get(run_id)
            .map(RunRecord::pending_jobs)
            .ok_or_else(|| RegistryError::UnknownRun(run_id.into()))?;
        if !pending.is_empty() {
            return Err(RegistryError::JobsStillRunning(pending));
        }
        let record = self
            .runs
            .remove(run_id)
            .ok_or_else(|| RegistryError::UnknownRun(run_id.into()))?;
        Ok(settlement_of(&record))
    }
    /// Crash settlement (RP-U5): pending jobs settle synthetically failed.
    pub fn settle_crashed(&mut self, run_id: &str) -> Result<SettlementDto, RegistryError> {
        let run = self
            .runs
            .get_mut(run_id)
            .ok_or_else(|| RegistryError::UnknownRun(run_id.into()))?;
        for job in run.jobs.values_mut() {
            if !job.state.is_terminal() {
                job.state = JobState::Failed;
            }
        }
        let record = self.runs.remove(run_id).expect("run checked above");
        Ok(settlement_of(&record))
    }
    /// Raise the depth floor monotonically (never lowers); returns effective.
    pub fn raise_depth_floor(&mut self, run_id: &str, floor: u32) -> Result<u32, RegistryError> {
        let run = self
            .runs
            .get_mut(run_id)
            .ok_or_else(|| RegistryError::UnknownRun(run_id.into()))?;
        run.depth_floor = run.depth_floor.max(floor);
        Ok(run.depth_floor)
    }
}

fn settlement_of(record: &RunRecord) -> SettlementDto {
    let count = |s: JobState| record.jobs.values().filter(|j| j.state == s).count();
    SettlementDto {
        run_id: record.run_id.clone(),
        completed_jobs: count(JobState::Completed),
        failed_jobs: count(JobState::Failed),
        was_stopping: record.state == RunState::Stopping,
    }
}
