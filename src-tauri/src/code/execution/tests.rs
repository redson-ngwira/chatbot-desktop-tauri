//! Integration tests for the run/ticket lifecycle (moved verbatim from
//! the former `execution::tests` module in `mod.rs`).

use super::super::checks;
use super::super::protocol::{
    BeginRunRequest, ChildDescriptorDto, DOOM_LOOP_REFUSAL, DUPLICATE_ID_REFUSAL, Decision,
    RUN_BUSY_REFUSAL,
};
use super::super::state::CodeState;
use super::registry::{JobOutcome, JobRecord, RunRecord};
use super::subagents::read_parent_links;
use super::tools;
use super::{begin_at, begin_delegated_at, capabilities_at, end_at, execute_at, prepare_at};
use redchats_code_core::policy::AgentMode;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

fn temp(tag: &str) -> PathBuf {
    static N: AtomicU64 = AtomicU64::new(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-code-exec-{tag}-{}-{}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}
fn state_with_run(root: &Path) -> (CodeState, PathBuf) {
    let jdir = temp("j");
    let state = CodeState::with_parts(
        std::sync::Arc::new(tools::UnavailableCheckSandbox),
        Some(jdir.clone()),
    );
    begin_at(&state, "acct", AgentMode::Build, None, root).unwrap();
    (state, jdir)
}
fn catalog() -> checks::programs::Catalog {
    Default::default()
}

// RP-U5 replaces the single-active-run admission with the bounded
// registry (cap 8): a second begin now succeeds (the former
// `second_begin_refused_with_busy_literal` assertion is superseded
// by this test plus the cap refusal below, where the pinned
// RUN_BUSY literal still applies).
#[test]
fn second_begin_succeeds_under_registry_cap() {
    let root = temp("root");
    let (state, _j) = state_with_run(&root);
    let second = begin_at(&state, "acct", AgentMode::Build, None, &root).unwrap();
    assert_ne!(second.run_id, "run-1");
    assert_eq!(state.registry_len(), 2, "both runs registered");
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn ninth_begin_refused_at_cap_and_end_frees_slot() {
    let root = temp("root");
    let (state, _j) = state_with_run(&root);
    let mut first = None;
    for i in 0..7 {
        let begun = begin_at(&state, "acct", AgentMode::Build, None, &root).unwrap();
        if i == 0 {
            first = Some(begun.run_id.clone());
        }
    }
    assert_eq!(state.registry_len(), 8);
    assert_eq!(
        begin_at(&state, "acct", AgentMode::Build, None, &root).unwrap_err(),
        RUN_BUSY_REFUSAL,
        "cap refusal reuses the pinned busy literal (RP-U5/RP-G8)"
    );
    let caps = capabilities_at(&state, &catalog());
    assert_eq!(caps.max_concurrent_runs, 8);
    assert_eq!(caps.max_jobs_per_run, 10);
    assert_eq!(caps.runs.len(), 8, "live roster from the registry");
    assert!(caps.runs.iter().all(|r| r.started_at_ms.is_some()));
    let ended = end_at(&state, &first.expect("first extra run id")).unwrap();
    assert!(ended.ended && !ended.was_executing);
    assert_eq!(state.registry_len(), 7, "settlement frees the slot");
    begin_at(&state, "acct", AgentMode::Build, None, &root).unwrap();
    assert_eq!(state.registry_len(), 8);
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn end_refuses_while_jobs_still_running_then_settles() {
    let root = temp("root");
    let (state, _j) = state_with_run(&root);
    let run_id = state
        .with_run(|s| Ok(s.as_ref().map(|r| r.run_id.clone()).unwrap()))
        .unwrap();
    state
        .with_registry(|reg| {
            reg.add_job(&run_id, JobRecord::new("job-a", "shell", "build"))
                .map(|_| ())
                .map_err(|e| e.to_string())
        })
        .unwrap();
    let refused = end_at(&state, &run_id).unwrap_err();
    assert!(
        refused.contains("job-a"),
        "JobsStillRunning names jobs: {refused}"
    );
    assert!(state.has_active_run(), "refusal leaves the slot held");
    state
        .with_registry(|reg| {
            reg.settle_job(&run_id, "job-a", JobOutcome::Completed)
                .map_err(|e| e.to_string())
        })
        .unwrap();
    assert!(end_at(&state, &run_id).unwrap().ended);
    assert!(!state.has_active_run());
    assert_eq!(state.registry_len(), 0);
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn delegated_begin_records_lineage_and_writes_parent_link() {
    let root = temp("root");
    let jdir = temp("j");
    let state = CodeState::with_parts(
        std::sync::Arc::new(tools::UnavailableCheckSandbox),
        Some(jdir.clone()),
    );
    state
        .with_registry(|reg| {
            let mut rec = RunRecord::new("run-parent", "/repo");
            rec.task_id = Some("task-parent".into());
            rec.depth_floor = 2;
            reg.register(rec).map_err(|e| e.to_string())
        })
        .unwrap();
    let child = begin_delegated_at(
        &state,
        &BeginRunRequest {
            account: "acct".into(),
            root: root.to_string_lossy().into_owned(),
            mode: AgentMode::Build,
            permissions: None,
            descriptor: Some(ChildDescriptorDto {
                version: 1,
                provider: None,
                model: None,
                effort: None,
                persona: None,
                tool_filter: None,
            }),
            parent_task_id: Some("task-parent".into()),
            depth_floor: None,
        },
    )
    .unwrap();
    let record = state
        .with_registry(|reg| Ok(reg.get(&child.run_id).expect("child registered").clone()))
        .unwrap();
    assert_eq!(record.parent_run_id.as_deref(), Some("run-parent"));
    assert_eq!(record.parent_task_id.as_deref(), Some("task-parent"));
    assert_eq!(record.depth_floor, 3, "parent floor + 1");
    assert!(record.started_at_ms.is_some());
    let links = read_parent_links(&jdir).unwrap();
    assert_eq!(links.len(), 1, "link written before registration");
    assert_eq!(links[0].child_run_id, child.run_id);
    assert_eq!(links[0].descriptor_version, 1);
    let _ = fs::remove_dir_all(&root);
    let _ = fs::remove_dir_all(&jdir);
}
#[test]
fn ticket_lifecycle_single_use_decline_and_automatic_refusal() {
    let root = temp("root");
    fs::write(root.join("a.txt"), "alpha\n").unwrap();
    let (state, jdir) = state_with_run(&root);
    let cat = catalog();
    let p = prepare_at(
        &state,
        &cat,
        "c1",
        "read_file",
        &serde_json::json!({"path": "a.txt"}),
    )
    .unwrap();
    assert!(!p.needs_approval);
    assert_eq!(
        prepare_at(
            &state,
            &cat,
            "c1",
            "read_file",
            &serde_json::json!({"path": "a.txt"})
        )
        .unwrap_err(),
        DUPLICATE_ID_REFUSAL
    );
    let done = execute_at(
        &state,
        &jdir,
        &cat,
        &p.ticket_id,
        Some(Decision::Automatic),
        None,
    )
    .unwrap();
    assert!(done.ok && done.output.unwrap().to_string().contains("alpha"));
    assert!(
        execute_at(
            &state,
            &jdir,
            &cat,
            &p.ticket_id,
            Some(Decision::Automatic),
            None
        )
        .is_err(),
        "consumed ticket refused"
    );
    let p2 = prepare_at(
        &state,
        &cat,
        "c2",
        "stage_document",
        &serde_json::json!({"path": "a.txt", "content": "beta\n"}),
    )
    .unwrap();
    assert!(p2.needs_approval);
    let declined = execute_at(
        &state,
        &jdir,
        &cat,
        &p2.ticket_id,
        Some(Decision::Decline),
        Some("not yet".into()),
    )
    .unwrap();
    assert!(!declined.ok && declined.error.as_deref() == Some("not yet"));
    assert_eq!(
        fs::read_to_string(root.join("a.txt")).unwrap(),
        "alpha\n",
        "decline writes nothing"
    );
    let p3 = prepare_at(
        &state,
        &cat,
        "c3",
        "stage_document",
        &serde_json::json!({"path": "a.txt", "content": "beta\n"}),
    )
    .unwrap();
    let refused = execute_at(
        &state,
        &jdir,
        &cat,
        &p3.ticket_id,
        Some(Decision::Automatic),
        None,
    )
    .unwrap();
    assert!(
        !refused.ok && refused.trace.outcome == "declined",
        "Automatic cannot satisfy needs-approval"
    );
    let _ = fs::remove_dir_all(&root);
}
#[test]
fn doom_loop_and_end_run_clear_pending() {
    let root = temp("root");
    fs::write(root.join("a.txt"), "alpha\n").unwrap();
    let (state, jdir) = state_with_run(&root);
    let cat = catalog();
    for i in 0..3 {
        prepare_at(
            &state,
            &cat,
            &format!("c{i}"),
            "read_file",
            &serde_json::json!({"path": "a.txt"}),
        )
        .unwrap();
    }
    assert_eq!(
        prepare_at(
            &state,
            &cat,
            "c3",
            "read_file",
            &serde_json::json!({"path": "a.txt"})
        )
        .unwrap_err(),
        DOOM_LOOP_REFUSAL
    );
    prepare_at(&state, &cat, "other", "list_files", &serde_json::json!({})).unwrap();
    assert!(
        prepare_at(
            &state,
            &cat,
            "c4",
            "read_file",
            &serde_json::json!({"path": "a.txt"})
        )
        .is_err(),
        "different call does not reset"
    );
    let run_id = state
        .with_run(|s| Ok(s.as_ref().map(|r| r.run_id.clone()).unwrap()))
        .unwrap();
    end_at(&state, &run_id).unwrap();
    assert!(execute_at(&state, &jdir, &cat, "ticket-whatever", None, None).is_err());
    let _ = fs::remove_dir_all(&root);
}
#[test]
fn capabilities_report_unavailable_without_grant_fields() {
    let caps = capabilities_at(&CodeState::new(), &catalog());
    assert_eq!(caps.enforcement, "unavailable");
    assert!(!caps.writable_checks && caps.check_programs.is_empty());
    let json = serde_json::to_string(&caps).unwrap();
    assert!(
        !json.contains("directoryCreation") && !json.contains("grant"),
        "facts only: {json}"
    );
}
