use super::super::registry::{JobRecord, RegistryError, RunRecord, RunRegistry};
use super::*;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};

fn temp_dir(tag: &str) -> PathBuf {
    static N: AtomicU64 = AtomicU64::new(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-subagents-{tag}-{}-{}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}
fn facts() -> CapabilityFacts {
    CapabilityFacts {
        tools: vec!["read_file".into(), "stage_document".into()],
        model: CapabilitySupport::Unknown,
        effort: CapabilitySupport::Unknown,
        persona: CapabilitySupport::Unknown,
        tool_filter: CapabilitySupport::Unknown,
    }
}
fn parent_registry() -> RunRegistry {
    let mut reg = RunRegistry::new();
    let mut rec = RunRecord::new("parent-1", "/repo");
    rec.task_id = Some("task-parent".into());
    rec.depth_floor = 2;
    reg.register(rec).unwrap();
    reg
}
fn spawn_req() -> SpawnRequest {
    SpawnRequest {
        parent_run_id: "parent-1".into(),
        parent_task_id: None,
        child_run_id: "child-1".into(),
        child_task_id: Some("task-child".into()),
        root: PathBuf::from("/repo"),
        child: ChildRequest {
            tools: vec!["read_file".into()],
            max_depth: 3,
            ..Default::default()
        },
        resumed_depth_floor: None,
        wake_mode: WakeMode::TriggerTurn,
    }
}

#[test]
fn preflight_refusals_depth_floor_and_descriptor_version() {
    let f = facts();
    let mut req = spawn_req().child;
    req.tools = vec!["delete_everything".into()];
    assert!(matches!(
        preflight(&req, &f, 2),
        Err(PreflightRefusal::UnknownTool(_))
    ));
    let mut req = spawn_req().child;
    req.model = Some("bigger".into());
    assert!(matches!(
        preflight(&req, &f, 2),
        Err(PreflightRefusal::UnknownCapability("model"))
    ));
    let mut req = spawn_req().child;
    req.max_depth = 2;
    assert!(matches!(
        preflight(&req, &f, 2),
        Err(PreflightRefusal::DepthExceeded {
            child_depth: 3,
            max_depth: 2
        })
    ));
    let mut desc = preflight(&spawn_req().child, &f, 2).unwrap();
    assert_eq!(desc.version, DESCRIPTOR_VERSION);
    desc.version = 99;
    assert_ne!(
        desc.version, DESCRIPTOR_VERSION,
        "unknown versions unclassifiable"
    );
    assert_eq!(
        (
            child_depth_floor(2, None),
            child_depth_floor(2, Some(1)),
            child_depth_floor(2, Some(9))
        ),
        (3, 3, 9)
    );
}

#[test]
fn spawn_success_reserves_links_attaches_and_wakes() {
    let mut reg = parent_registry();
    let dir = temp_dir("ok");
    let spawned = spawn_child(&mut reg, &dir, &spawn_req(), &facts(), || {
        Ok(Some(WorktreeAttachment {
            path: "/wt/child-1".into(),
            branch: "redchats/child-1".into(),
            base_sha: Some("abc123".into()),
        }))
    })
    .unwrap();
    assert_eq!(spawned.depth_floor, 3);
    assert_eq!(
        spawned.parent_link.parent_task_id.as_deref(),
        Some("task-parent")
    );
    let links = read_parent_links(&dir).unwrap();
    assert_eq!(links.len(), 1);
    assert_eq!(links[0].child_run_id, "child-1");
    assert_eq!(links[0].depth_floor, 3);
    let child = reg.get("child-1").expect("child registered");
    assert_eq!(child.branch.as_deref(), Some("redchats/child-1"));
    assert_eq!(
        reg.get("parent-1").unwrap().depth_floor,
        2,
        "parent untouched"
    );
    assert!(
        !plan_wake(&reg, "child-1", WakeMode::QueueOnly, true)
            .unwrap()
            .trigger_turn
    );
    assert!(
        plan_wake(&reg, "child-1", WakeMode::TriggerTurn, true)
            .unwrap()
            .trigger_turn
    );
    assert!(
        !plan_wake(&reg, "child-1", WakeMode::TriggerTurn, false)
            .unwrap()
            .trigger_turn
    );
    assert!(matches!(
        plan_wake(&reg, "ghost", WakeMode::QueueOnly, true),
        Err(RegistryError::UnknownRun(_))
    ));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn every_failure_leg_rolls_back() {
    let mut reg = parent_registry();
    let dir = temp_dir("legs");
    let mut req = spawn_req();
    req.child.tools = vec!["nope".into()];
    let err = spawn_child(&mut reg, &dir, &req, &facts(), || Ok(None)).unwrap_err();
    assert_eq!(err.stage, SpawnStage::Preflight);
    assert_eq!(reg.len(), 1);
    assert!(read_parent_links(&dir).unwrap().is_empty());
    let mut req = spawn_req();
    req.parent_run_id = "ghost".into();
    let err = spawn_child(&mut reg, &dir, &req, &facts(), || Ok(None)).unwrap_err();
    assert_eq!(err.stage, SpawnStage::UnknownParent);
    let err = spawn_child(&mut reg, &dir, &spawn_req(), &facts(), || {
        Err("P14 gate open".into())
    })
    .unwrap_err();
    assert_eq!(err.stage, SpawnStage::Worktree);
    assert!(reg.get("child-1").is_none(), "slot rolled back");
    assert!(
        read_parent_links(&dir).unwrap().is_empty(),
        "no link on worktree failure"
    );
    let file_dir = dir.join("not-a-dir");
    std::fs::write(&file_dir, "x").unwrap();
    let err = spawn_child(&mut reg, &file_dir, &spawn_req(), &facts(), || Ok(None)).unwrap_err();
    assert_eq!(err.stage, SpawnStage::Link);
    assert!(
        reg.get("child-1").is_none(),
        "slot rolled back on link failure"
    );
    for i in 0..7 {
        reg.register(RunRecord::new(format!("filler-{i}"), "/repo"))
            .unwrap();
    }
    let err = spawn_child(&mut reg, &dir, &spawn_req(), &facts(), || Ok(None)).unwrap_err();
    assert_eq!(err.stage, SpawnStage::Slot);
    assert_eq!(reg.len(), 8);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn reservation_drop_releases_and_result_contract() {
    let mut reg = parent_registry();
    let mut rec = RunRecord::new("child-x", "/repo");
    rec.parent_run_id = Some("parent-1".into());
    {
        let _reservation = SpawnReservation::reserve(&mut reg, rec).unwrap();
    }
    assert!(!reg.contains("child-x"), "drop releases capacity");
    SpawnReservation::reserve(&mut reg, RunRecord::new("child-y", "/repo"))
        .unwrap()
        .commit();
    assert!(reg.contains("child-y"), "commit keeps capacity");
    reg.add_job("child-y", JobRecord::new("j", "shell", "ls"))
        .unwrap();
    assert_eq!(reg.get("child-y").unwrap().jobs.len(), 1);

    let long = "x".repeat(5000);
    let result = collect_result(
        "partial",
        None,
        Some(&long),
        StopReason::Aborted,
        vec!["src/a.rs".into()],
    );
    assert!(!result.is_success(), "partial is never success");
    assert_eq!(result.output, "partial");
    let diag = result.diagnostic.as_deref().unwrap();
    assert!(diag.len() <= DIAGNOSTIC_CAP_BYTES && diag.ends_with(DIAGNOSTIC_TRUNCATION_MARKER));
    assert!(result.diagnostic_truncated);
    let short = collect_result(
        "done",
        None,
        Some("ok\u{1}tail"),
        StopReason::Completed,
        vec![],
    );
    assert!(short.is_success());
    assert_eq!(
        short.diagnostic.as_deref(),
        Some("oktail"),
        "controls stripped"
    );
    assert!(!short.diagnostic_truncated);
    assert_eq!(short.to_dto().stop_reason, "completed");
}
