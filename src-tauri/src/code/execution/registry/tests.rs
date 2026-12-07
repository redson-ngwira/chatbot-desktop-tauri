use super::*;

fn reg_with(run_id: &str, floor: u32) -> RunRegistry {
    let mut reg = RunRegistry::new();
    let mut rec = RunRecord::new(run_id, PathBuf::from("/repo"));
    rec.depth_floor = floor;
    reg.register(rec).unwrap();
    reg
}

#[test]
fn caps_duplicates_and_depth_floor() {
    let mut reg = RunRegistry::new();
    for i in 0..RUN_REGISTRY_CAP {
        reg.register(RunRecord::new(format!("run-{i}"), "/repo"))
            .unwrap();
    }
    let full = reg.register(RunRecord::new("run-x", "/repo")).unwrap_err();
    assert!(
        matches!(full, RegistryError::RegistryFull { cap: 8 }),
        "{full:?}"
    );
    let dup = reg.register(RunRecord::new("run-0", "/repo")).unwrap_err();
    assert!(matches!(dup, RegistryError::DuplicateRun(_)), "{dup:?}");
    let mut reg = reg_with("run-3", 0);
    for i in 0..JOB_CAP_PER_RUN {
        reg.add_job("run-3", JobRecord::new(format!("j{i}"), "k", "l"))
            .unwrap();
    }
    let cap = reg
        .add_job("run-3", JobRecord::new("j-x", "k", "l"))
        .unwrap_err();
    assert!(
        matches!(cap, RegistryError::JobCapExceeded { cap: 10, .. }),
        "{cap:?}"
    );
    let dup_job = reg
        .add_job("run-3", JobRecord::new("j0", "k", "l"))
        .unwrap_err();
    assert!(
        matches!(dup_job, RegistryError::DuplicateJob { .. }),
        "{dup_job:?}"
    );
    assert_eq!(reg.raise_depth_floor("run-3", 3).unwrap(), 3);
    assert_eq!(
        reg.raise_depth_floor("run-3", 1).unwrap(),
        3,
        "floor never lowers"
    );
    assert_eq!(reg.get("run-3").unwrap().depth_floor, 3);
}

#[test]
fn stop_is_request_until_settlement_then_run_leaves() {
    let mut reg = reg_with("run-1", 0);
    let flag = reg
        .add_job("run-1", JobRecord::new("job-a", "shell", "build"))
        .unwrap();
    let verdict = reg.request_stop("run-1").unwrap();
    assert!(
        matches!(verdict, StopRequest::Requested { .. }),
        "{verdict:?}"
    );
    let run = reg.get("run-1").expect("still registered: stop != stopped");
    assert_eq!(run.state, RunState::Stopping);
    assert!(flag.load(Ordering::Relaxed), "job cancel flag set");
    assert_eq!(run.jobs["job-a"].state, JobState::Stopping);
    assert_eq!(reg.get("run-1").unwrap().pending_jobs(), ["job-a"]);
    let refused = reg.settle_run("run-1").unwrap_err();
    assert!(
        matches!(refused, RegistryError::JobsStillRunning(_)),
        "{refused:?}"
    );
    reg.settle_job("run-1", "job-a", JobOutcome::Completed)
        .unwrap();
    let again = reg.request_stop("run-1").unwrap();
    assert!(matches!(again, StopRequest::AlreadyFinished), "{again:?}");
    assert_eq!(again.to_dto("run-1").outcome, "already-finished");
    let settled = reg.settle_run("run-1").unwrap();
    assert_eq!(
        (
            settled.completed_jobs,
            settled.failed_jobs,
            settled.was_stopping
        ),
        (1, 0, true)
    );
    assert!(reg.get("run-1").is_none(), "removed only at settlement");
    let unknown = reg.request_stop("run-1").unwrap_err();
    assert!(
        matches!(unknown, RegistryError::UnknownRun(_)),
        "{unknown:?}"
    );
}

#[test]
fn crash_settles_synthetically_and_notices_drain_once() {
    let mut reg = reg_with("run-2", 0);
    reg.add_job("run-2", JobRecord::new("j1", "shell", "one"))
        .unwrap();
    reg.add_job("run-2", JobRecord::new("j2", "shell", "two"))
        .unwrap();
    reg.settle_job("run-2", "j1", JobOutcome::Completed)
        .unwrap();
    let notices = reg.drain_notices("run-2").unwrap();
    assert_eq!(notices.len(), 1, "only the settled job reports");
    assert_eq!(notices[0].job_id, "j1");
    assert!(
        reg.drain_notices("run-2").unwrap().is_empty(),
        "drained once"
    );
    let settled = reg.settle_crashed("run-2").unwrap();
    assert_eq!((settled.completed_jobs, settled.failed_jobs), (1, 1));
    assert!(reg.is_empty());
}
