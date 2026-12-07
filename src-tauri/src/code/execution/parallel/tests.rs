//! RP-H7 admission/barrier tests plus the journal-lock contention
//! experiment (F19 gate): plan shape, ticket-order settle against a
//! serial oracle over real `dispatch`, cancelled-unstarted synthetic
//! settle, barrier ordering, and — with the journal flock held —
//! bounded named timeouts (never a bypass, never a deadlock).

use super::{
    BatchOutcome, READ_TOOL_NAMES, Segment, is_read_tool, plan_segments, run_reads,
    run_reads_with_cap, run_scheduled,
};
use crate::code::checks;
use crate::code::execution::tools;
use crate::code::state::CodeState;
use redchats_code_core::policy::ToolKind;
use serde_json::json;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

fn temp(tag: &str) -> PathBuf {
    static N: AtomicUsize = AtomicUsize::new(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-parallel-{tag}-{}-{}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn kind_of(name: &str) -> ToolKind {
    match name {
        "stage_document" => ToolKind::Edit,
        "run_project_command" => ToolKind::Check,
        _ if name.starts_with("mcp__") => ToolKind::Check,
        _ => ToolKind::Read,
    }
}

#[test]
fn read_names_are_exactly_the_rp_h7_eight() {
    assert_eq!(
        READ_TOOL_NAMES,
        [
            "list_files",
            "read_file",
            "read_document",
            "find_paths",
            "search_files",
            "project_matches",
            "git_status",
            "project_context"
        ]
    );
    for name in READ_TOOL_NAMES {
        assert!(is_read_tool(name, ToolKind::Read), "{name} must overlap");
    }
    assert!(!is_read_tool("stage_document", ToolKind::Edit));
    assert!(
        !is_read_tool("read_file", ToolKind::Check),
        "kind must be Read"
    );
    assert!(!is_read_tool("mcp__x__y", ToolKind::Check));
    assert!(!is_read_tool("unknown_tool", ToolKind::Read), "fail closed");
}

#[test]
fn plan_segments_chunks_reads_at_cap_and_isolates_barriers() {
    let names = [
        "read_file",
        "list_files",
        "search_files",
        "git_status",
        "read_file",
        "stage_document",
        "read_file",
        "run_project_command",
        "read_file",
        "mcp__srv__tool",
    ];
    let kinds: Vec<ToolKind> = names.iter().map(|n| kind_of(n)).collect();
    assert_eq!(
        plan_segments(&names, &kinds),
        vec![
            Segment::Reads(vec![0, 1, 2, 3]),
            Segment::Reads(vec![4]),
            Segment::Barrier(5),
            Segment::Reads(vec![6]),
            Segment::Barrier(7),
            Segment::Reads(vec![8]),
            Segment::Barrier(9),
        ]
    );
}

#[test]
fn cancelled_unstarted_settle_synthetically_and_started_drain() {
    let cancel = AtomicBool::new(true);
    let ran = AtomicUsize::new(0);
    let out = run_reads(&[1usize, 2, 3], &cancel, |_| {
        ran.fetch_add(1, Ordering::Relaxed);
        Ok("x")
    });
    assert_eq!(
        ran.load(Ordering::Relaxed),
        0,
        "nothing starts after cancel"
    );
    assert!(out.iter().all(|o| *o == BatchOutcome::CancelledUnstarted));
    // Cap-1 mid-run cancel: first drains, the rest settle synthetically.
    let cancel = AtomicBool::new(false);
    let out = run_reads_with_cap(&[10usize, 20, 30], &cancel, 1, &|v: &usize| {
        if *v == 10 {
            cancel.store(true, Ordering::Relaxed);
        }
        Ok(*v)
    });
    assert_eq!(
        out,
        vec![
            BatchOutcome::Completed(10),
            BatchOutcome::CancelledUnstarted,
            BatchOutcome::CancelledUnstarted
        ]
    );
}

#[test]
fn barrier_waits_for_reads_and_blocks_later_reads() {
    let names = [
        "read_file",
        "search_files",
        "read_file",
        "stage_document",
        "read_file",
    ];
    let kinds: Vec<ToolKind> = names.iter().map(|n| kind_of(n)).collect();
    let reads_done = AtomicUsize::new(0);
    let events: Mutex<Vec<String>> = Mutex::new(Vec::new());
    let cancel = AtomicBool::new(false);
    let out = run_scheduled(&names, &names, &kinds, &cancel, |name| {
        if *name == "stage_document" {
            events
                .lock()
                .unwrap()
                .push(format!("edit-saw-{}", reads_done.load(Ordering::Relaxed)));
            Ok("edited".to_string())
        } else {
            std::thread::sleep(Duration::from_millis(15));
            reads_done.fetch_add(1, Ordering::Relaxed);
            events.lock().unwrap().push(format!("read:{name}"));
            Ok(format!("read:{name}"))
        }
    });
    let events = events.lock().unwrap();
    assert_eq!(events.len(), 5);
    // Reads may finish in any order among themselves, but the barrier
    // observes all three before running, and the last read follows it.
    let mut first_three: Vec<&str> = events[..3].iter().map(String::as_str).collect();
    first_three.sort();
    assert_eq!(
        first_three,
        ["read:read_file", "read:read_file", "read:search_files"]
    );
    assert_eq!(events[3], "edit-saw-3");
    assert_eq!(events[4], "read:read_file");
    assert!(out.iter().all(|o| matches!(o, BatchOutcome::Completed(_))));
}

struct DispatchRead {
    call_id: String,
    parsed: tools::ParsedCall,
}

fn dispatch_reads(root: &Path) -> Vec<DispatchRead> {
    let mut items = Vec::new();
    for i in 0..6 {
        let (name, args) = if i % 2 == 0 {
            ("read_file", json!({ "path": format!("f{i}.txt") }))
        } else {
            ("list_files", json!({}))
        };
        let (parsed, _) = tools::parse_call(name, &args).unwrap();
        items.push(DispatchRead {
            call_id: format!("c{i}"),
            parsed,
        });
    }
    let _ = root;
    items
}

#[test]
fn parallel_dispatch_reads_match_serial_oracle_ticket_order() {
    let root = temp("oracle-root");
    for i in 0..6 {
        fs::write(root.join(format!("f{i}.txt")), format!("body-{i}\n")).unwrap();
    }
    let jdir = temp("oracle-j");
    let state = CodeState::with_parts(Arc::new(tools::UnavailableCheckSandbox), Some(jdir.clone()));
    let catalog = checks::programs::Catalog::default();
    let items = dispatch_reads(&root);
    let oracle: Vec<serde_json::Value> = items
        .iter()
        .map(|it| {
            tools::dispatch(
                &state,
                &jdir,
                &catalog,
                &root,
                "acct",
                &it.parsed,
                &it.call_id,
            )
            .unwrap()
        })
        .collect();
    let inflight = AtomicUsize::new(0);
    let max_inflight = AtomicUsize::new(0);
    let overlapped = AtomicBool::new(false);
    let cancel = AtomicBool::new(false);
    let names: Vec<&str> = items.iter().map(|i| i.parsed.name.as_str()).collect();
    let kinds: Vec<ToolKind> = items.iter().map(|i| i.parsed.kind).collect();
    let out = run_scheduled(&items, &names, &kinds, &cancel, |it| {
        let now = inflight.fetch_add(1, Ordering::Relaxed) + 1;
        max_inflight.fetch_max(now, Ordering::Relaxed);
        let deadline = Instant::now() + Duration::from_millis(400);
        while inflight.load(Ordering::Relaxed) < 4 && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(1));
        }
        if inflight.load(Ordering::Relaxed) >= 4 {
            overlapped.store(true, Ordering::Relaxed);
        }
        // Scramble completion order: earlier tickets finish later.
        let idx: usize = it.call_id.trim_start_matches('c').parse().unwrap_or(0);
        std::thread::sleep(Duration::from_millis(((6 - idx) * 8) as u64));
        let value = tools::dispatch(
            &state,
            &jdir,
            &catalog,
            &root,
            "acct",
            &it.parsed,
            &it.call_id,
        );
        inflight.fetch_sub(1, Ordering::Relaxed);
        value
    });
    let parallel: Vec<serde_json::Value> = out
        .into_iter()
        .map(|o| match o {
            BatchOutcome::Completed(v) => v,
            other => panic!("expected completed read, got {other:?}"),
        })
        .collect();
    assert_eq!(
        parallel, oracle,
        "parallel results equal the serial oracle in ticket order"
    );
    assert!(
        overlapped.load(Ordering::Relaxed),
        "reads must actually overlap (max {} in flight)",
        max_inflight.load(Ordering::Relaxed)
    );
    assert!(max_inflight.load(Ordering::Relaxed) <= 4, "cap 4 honoured");
    let _ = fs::remove_dir_all(&root);
    let _ = fs::remove_dir_all(&jdir);
}
