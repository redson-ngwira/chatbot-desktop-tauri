//! Journal-lock contention experiment (RP-H7/F19 gate), split from
//! tests.rs by size: with the flock held, plain reads complete,
//! overlay opens time out bounded-by-name, release re-admits.

use super::{
    BatchOutcome, DEFAULT_JOURNAL_LOCK_TIMEOUT_MS, JOURNAL_LOCK_POLL_MS, ParallelError,
    open_journal_bounded, run_reads,
};
use crate::code::checks;
use crate::code::execution::tools;
use crate::code::state::CodeState;
use redchats_code_review::JournalHandle;
use serde_json::json;
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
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

struct DispatchRead {
    call_id: String,
    parsed: tools::ParsedCall,
}

fn dispatch_reads() -> Vec<DispatchRead> {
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
    items
}

/// Contention experiment (RP-H7/F19 gate): with the journal flock
/// held by a live handle, (a) plain dispatch reads still complete
/// correctly in parallel (they take no journal lock), (b) parallel
/// overlay opens queue bounded and fail named `JournalLockTimeout`
/// — Phase 1 serialisation honoured, never bypassed, never a
/// deadlock — and (c) after release the bounded open succeeds.
/// Prints measured timings for the gate report (`--nocapture`).
#[test]
fn contention_held_flock_bounded_timeout_then_release() {
    let root = temp("contention-root");
    fs::write(root.join("a.txt"), "alpha\n").unwrap();
    fs::write(root.join("f0.txt"), "body-0\n").unwrap();
    let jdir = temp("contention-j");
    let holder = JournalHandle::open(&jdir, "acct", &root).unwrap();
    let state = CodeState::with_parts(Arc::new(tools::UnavailableCheckSandbox), Some(jdir.clone()));
    let catalog = checks::programs::Catalog::default();
    // (a) plain reads do not touch the journal: correct under contention.
    let items = dispatch_reads();
    let cancel = AtomicBool::new(false);
    let plain = run_reads(&items[..2], &cancel, |it| {
        tools::dispatch(
            &state,
            &jdir,
            &catalog,
            &root,
            "acct",
            &it.parsed,
            &it.call_id,
        )
    });
    assert!(
        plain
            .iter()
            .all(|o| matches!(o, BatchOutcome::Completed(_)))
    );
    // (b) parallel bounded opens while held: all time out by name.
    let start = Instant::now();
    let overlays = run_reads(&[0usize, 1, 2, 3], &cancel, |_| {
        open_journal_bounded(&jdir, "acct", &root, Duration::from_millis(40))
            .map(|_| "opened".to_string())
            .map_err(|e| e.to_string())
    });
    let elapsed = start.elapsed();
    assert_eq!(overlays.len(), 4);
    for outcome in &overlays {
        match outcome {
            BatchOutcome::Failed(message) => {
                assert!(
                    message.contains("journal lock timeout"),
                    "named timeout: {message}"
                );
            }
            other => panic!("expected named lock timeout, got {other:?}"),
        }
    }
    assert!(
        elapsed >= Duration::from_millis(35),
        "queue actually waited: {elapsed:?}"
    );
    assert!(
        elapsed < Duration::from_secs(3),
        "bounded, no deadlock: {elapsed:?}"
    );
    eprintln!(
        "contention experiment: 4 overlay opens under held flock all timed out named; \
         elapsed={elapsed:?} (timeout=40ms, poll={JOURNAL_LOCK_POLL_MS}ms, default timeout={DEFAULT_JOURNAL_LOCK_TIMEOUT_MS}ms); plain reads completed correctly meanwhile"
    );
    // (c) release -> bounded open succeeds promptly.
    drop(holder);
    let start = Instant::now();
    let handle = open_journal_bounded(&jdir, "acct", &root, Duration::from_millis(500)).unwrap();
    eprintln!(
        "contention experiment: after release open succeeded in {:?}",
        start.elapsed()
    );
    assert!(matches!(handle.data().version, 1));
    drop(handle);
    // Zero-timeout single attempt while held again: immediate named failure.
    let holder = JournalHandle::open(&jdir, "acct", &root).unwrap();
    let err = open_journal_bounded(&jdir, "acct", &root, Duration::ZERO).unwrap_err();
    assert!(matches!(err, ParallelError::JournalLockTimeout { .. }));
    drop(holder);
    let _ = fs::remove_dir_all(&root);
    let _ = fs::remove_dir_all(&jdir);
}
