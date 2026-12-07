//! RP-H7 ticket-admission tests (split from `tickets.rs` for the
//! file-size ratchet; house pattern as in `parallel/*_tests.rs`).

use super::*;
use crate::code::execution::begin_at;
use redchats_code_core::policy::AgentMode;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

fn temp(tag: &str) -> PathBuf {
    static N: AtomicUsize = AtomicUsize::new(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-tickets-{tag}-{}-{}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn state_with_run(root: &Path) -> (CodeState, PathBuf) {
    let jdir = temp("j");
    let state = CodeState::with_parts(Arc::new(tools::UnavailableCheckSandbox), Some(jdir.clone()));
    begin_at(&state, "acct", AgentMode::Build, None, root).unwrap();
    (state, jdir)
}

fn catalog() -> checks::programs::Catalog {
    Default::default()
}

#[derive(Default)]
struct Fake {
    inflight: AtomicUsize,
    max_inflight: AtomicUsize,
    overlapped: AtomicBool,
    dispatches: AtomicUsize,
}

/// Fake dispatch: rendezvous until a second ticket is in flight
/// (2s deadline so a serialising regression fails, never hangs),
/// then settle with the call id as output.
fn rendezvous_fake(
    fake: &Fake,
) -> impl Fn(
    &CodeState,
    &Path,
    &checks::programs::Catalog,
    &Path,
    &str,
    &tools::ParsedCall,
    &str,
) -> Result<serde_json::Value, String>
+ '_ {
    move |_, _, _, _, _, _, call_id| {
        fake.dispatches.fetch_add(1, Ordering::Relaxed);
        let now = fake.inflight.fetch_add(1, Ordering::Relaxed) + 1;
        fake.max_inflight.fetch_max(now, Ordering::Relaxed);
        let deadline = Instant::now() + Duration::from_secs(2);
        while fake.inflight.load(Ordering::Relaxed) < 2 && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(1));
        }
        if fake.inflight.load(Ordering::Relaxed) >= 2 {
            fake.overlapped.store(true, Ordering::Relaxed);
        }
        std::thread::sleep(Duration::from_millis(10));
        fake.inflight.fetch_sub(1, Ordering::Relaxed);
        Ok(serde_json::json!({ "call_id": call_id }))
    }
}

#[test]
fn two_read_tickets_execute_concurrently() {
    let root = temp("root");
    fs::write(root.join("a.txt"), "alpha\n").unwrap();
    fs::write(root.join("b.txt"), "beta\n").unwrap();
    let (state, jdir) = state_with_run(&root);
    let cat = catalog();
    let p1 = prepare_at(
        &state,
        &cat,
        "c1",
        "read_file",
        &serde_json::json!({"path": "a.txt"}),
    )
    .unwrap();
    let p2 = prepare_at(
        &state,
        &cat,
        "c2",
        "read_file",
        &serde_json::json!({"path": "b.txt"}),
    )
    .unwrap();
    let fake = Fake::default();
    let (r1, r2) = std::thread::scope(|scope| {
        let h1 = scope.spawn(|| {
            execute_at_inner(
                &state,
                &jdir,
                &cat,
                &p1.ticket_id,
                Some(Decision::Automatic),
                None,
                rendezvous_fake(&fake),
            )
        });
        let h2 = scope.spawn(|| {
            execute_at_inner(
                &state,
                &jdir,
                &cat,
                &p2.ticket_id,
                Some(Decision::Automatic),
                None,
                rendezvous_fake(&fake),
            )
        });
        (h1.join().unwrap(), h2.join().unwrap())
    });
    let r1 = r1.unwrap();
    let r2 = r2.unwrap();
    assert!(r1.ok && r2.ok, "both reads settle ok: {r1:?} {r2:?}");
    assert_eq!(r1.trace.ticket_id, p1.ticket_id);
    assert_eq!(r2.trace.ticket_id, p2.ticket_id);
    assert!(
        fake.overlapped.load(Ordering::Relaxed),
        "two read tickets must actually overlap in dispatch"
    );
    assert!(
        state.executing_tickets.lock().unwrap().is_empty(),
        "in-flight map drained after both settle"
    );
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn single_use_preserved_under_concurrent_execute() {
    let root = temp("root2");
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
    let fake = Fake::default();
    let results: Vec<Result<ToolResult, String>> = std::thread::scope(|scope| {
        let handles: Vec<_> = (0..2)
            .map(|_| {
                scope.spawn(|| {
                    execute_at_inner(
                        &state,
                        &jdir,
                        &cat,
                        &p.ticket_id,
                        Some(Decision::Automatic),
                        None,
                        rendezvous_fake(&fake),
                    )
                })
            })
            .collect();
        handles.into_iter().map(|h| h.join().unwrap()).collect()
    });
    let oks = results.iter().filter(|r| r.is_ok()).count();
    let errs: Vec<&String> = results.iter().filter_map(|r| r.as_ref().err()).collect();
    assert_eq!(oks, 1, "exactly one execute wins the ticket: {results:?}");
    assert_eq!(errs.len(), 1);
    assert!(
        errs[0].contains("single-use prepare->decide->execute"),
        "loser refused as already used: {}",
        errs[0]
    );
    assert_eq!(
        fake.dispatches.load(Ordering::Relaxed),
        1,
        "dispatch ran exactly once"
    );
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn write_ticket_queues_behind_in_flight_read() {
    let root = temp("root3");
    fs::write(root.join("a.txt"), "alpha\n").unwrap();
    let (state, jdir) = state_with_run(&root);
    let cat = catalog();
    let read = prepare_at(
        &state,
        &cat,
        "c-read",
        "read_file",
        &serde_json::json!({"path": "a.txt"}),
    )
    .unwrap();
    let write = prepare_at(
        &state,
        &cat,
        "c-write",
        "stage_document",
        &serde_json::json!({"path": "a.txt", "content": "beta\n"}),
    )
    .unwrap();
    let events: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
    let release: Arc<(Mutex<bool>, Condvar)> = Arc::new((Mutex::new(false), Condvar::new()));
    std::thread::scope(|scope| {
        let state_ref = &state;
        let jdir_ref = &jdir;
        let cat_ref = &cat;
        let ev_read = Arc::clone(&events);
        let rel_read = Arc::clone(&release);
        let read_handle = scope.spawn(move || {
            let ev = ev_read;
            let rel = rel_read;
            execute_at_inner(
                state_ref,
                jdir_ref,
                cat_ref,
                &read.ticket_id,
                Some(Decision::Automatic),
                None,
                move |_, _, _, _, _, _, _call_id| {
                    ev.lock().unwrap().push("read-enter".to_owned());
                    let deadline = Instant::now() + Duration::from_secs(5);
                    let mut released = rel.0.lock().unwrap();
                    while !*released && Instant::now() < deadline {
                        let (guard, _) = rel
                            .1
                            .wait_timeout(released, Duration::from_millis(50))
                            .unwrap();
                        released = guard;
                    }
                    drop(released);
                    ev.lock().unwrap().push("read-exit".to_owned());
                    Ok(serde_json::json!({ "call_id": "c-read" }))
                },
            )
        });
        // Wait until the read is actually dispatching.
        let deadline = Instant::now() + Duration::from_secs(2);
        while !events.lock().unwrap().iter().any(|e| e == "read-enter") && Instant::now() < deadline
        {
            std::thread::sleep(Duration::from_millis(1));
        }
        let ev_write = Arc::clone(&events);
        let write_handle = scope.spawn(move || {
            execute_at_inner(
                state_ref,
                jdir_ref,
                cat_ref,
                &write.ticket_id,
                Some(Decision::Once),
                None,
                move |_, _, _, _, _, _, _call_id| {
                    ev_write.lock().unwrap().push("write-enter".to_owned());
                    Ok(serde_json::json!({ "call_id": "c-write" }))
                },
            )
        });
        std::thread::sleep(Duration::from_millis(150));
        assert_eq!(
            events.lock().unwrap().as_slice(),
            ["read-enter"],
            "barrier must not dispatch while a read is in flight"
        );
        {
            let mut released = release.0.lock().unwrap();
            *released = true;
        }
        release.1.notify_all();
        let read_result = read_handle.join().unwrap().unwrap();
        let write_result = write_handle.join().unwrap().unwrap();
        assert!(read_result.ok);
        assert!(write_result.ok);
        assert_eq!(
            events.lock().unwrap().as_slice(),
            ["read-enter", "read-exit", "write-enter"],
            "write queues behind the read, then runs alone"
        );
    });
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn read_admission_never_exceeds_cap_four() {
    let root = temp("root4");
    for i in 0..6 {
        fs::write(root.join(format!("f{i}.txt")), format!("body-{i}\n")).unwrap();
    }
    let (state, jdir) = state_with_run(&root);
    let cat = catalog();
    let mut tickets = Vec::new();
    for i in 0..6 {
        tickets.push(
            prepare_at(
                &state,
                &cat,
                &format!("c{i}"),
                "read_file",
                &serde_json::json!({"path": format!("f{i}.txt")}),
            )
            .unwrap()
            .ticket_id,
        );
    }
    let fake = Arc::new(Fake::default());
    let results: Vec<Result<ToolResult, String>> = std::thread::scope(|scope| {
        let state_ref = &state;
        let jdir_ref = &jdir;
        let cat_ref = &cat;
        let mut handles = Vec::new();
        for ticket_id in &tickets {
            let fake = Arc::clone(&fake);
            handles.push(scope.spawn(move || {
                execute_at_inner(
                    state_ref,
                    jdir_ref,
                    cat_ref,
                    ticket_id,
                    Some(Decision::Automatic),
                    None,
                    move |_, _, _, _, _, _, call_id| {
                        fake.dispatches.fetch_add(1, Ordering::Relaxed);
                        let now = fake.inflight.fetch_add(1, Ordering::Relaxed) + 1;
                        fake.max_inflight.fetch_max(now, Ordering::Relaxed);
                        std::thread::sleep(Duration::from_millis(100));
                        fake.inflight.fetch_sub(1, Ordering::Relaxed);
                        Ok(serde_json::json!({ "call_id": call_id }))
                    },
                )
            }));
        }
        handles.into_iter().map(|h| h.join().unwrap()).collect()
    });
    assert!(
        results
            .iter()
            .all(|r| r.as_ref().map(|t| t.ok).unwrap_or(false)),
        "all six reads settle ok: {results:?}"
    );
    let max = fake.max_inflight.load(Ordering::Relaxed);
    assert!(max <= READ_BATCH_CAP, "cap 4 honoured, saw {max}");
    assert!(max >= 2, "reads overlapped under the cap, saw {max}");
    let _ = fs::remove_dir_all(&root);
}
