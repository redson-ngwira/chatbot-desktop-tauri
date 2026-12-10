//! RSS + queue-volume measurement harness (RP-U16, PLAN F21-T5).
//!
//! Repeatable in-process measurement over a synthetic workload
//! (journal stage→apply→undo cycles at the 64 KiB editor pin plus a
//! 300-file literal search), reporting resident set from
//! `/proc/self/status` `VmRSS` against the eng-10/PLAN row-48 targets
//! (idle < 500 MiB, work delta < 300 MiB) and the bounded-queue
//! evidence (search collection vs retention, journal record count
//! vs the pinned cap). Numbers print verbatim (`--nocapture`); the
//! assertions encode the targets so a regression fails loudly with
//! the measured values in the message. Linux-only measurement (the
//! `/proc` source); other OSes record the skip honestly — the macOS/
//! Windows legs are RP-I13 (B-MAC/B-WIN), never faked here.
//!
//! RP-A12: synthetic + hand-authored content only, temp dirs only.

#[allow(dead_code)]
mod common;

use common::{ACCOUNT, TempProject};
use redchats_code_review::{JournalHandle, apply, stage_document, undo};
use redchats_code_search::{IncludeFilter, SearchLimits, SearchMode, SearchRequest, find};
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;

/// eng-10 target ceilings (PLAN §4 row 48). Targets, not measurements,
/// until this harness runs — it now runs under `cargo test`.
const IDLE_MAX_KIB: u64 = 500 * 1024;
const DELTA_MAX_KIB: u64 = 300 * 1024;
const SEARCH_FILES: usize = 300;
const JOURNAL_CYCLES: usize = 120;

#[cfg(target_os = "linux")]
fn rss_kib() -> Option<u64> {
    let status = std::fs::read_to_string("/proc/self/status").ok()?;
    status.lines().find_map(|line| {
        let rest = line.strip_prefix("VmRSS:")?;
        rest.split_whitespace().next()?.parse().ok()
    })
}

#[cfg(not(target_os = "linux"))]
fn rss_kib() -> Option<u64> {
    None
}

/// Stage→apply→undo the same 64 KiB file `JOURNAL_CYCLES` times;
/// returns the peak journal record count seen (1 during a cycle).
fn journal_workload(root: &std::path::Path, journal: &mut JournalHandle) -> usize {
    let path = "doc/big.txt";
    let next = "y".repeat(64 * 1024);
    let mut peak = 0usize;
    for i in 0..JOURNAL_CYCLES {
        let id = format!("rss-{i}");
        stage_document(root, journal, &id, path, Some(next.clone())).unwrap();
        peak = peak.max(journal.edits().len());
        let revision = journal.edits()[0].revision;
        apply(root, journal, &id, revision).unwrap();
        undo(root, journal, &id, revision).unwrap();
    }
    peak
}

#[test]
fn rss_and_queue_volumes_stay_within_eng10_targets() {
    let Some(idle_kib) = rss_kib() else {
        eprintln!("rss-harness: SKIP — VmRSS unavailable off Linux (B-MAC/B-WIN legs are RP-I13)");
        return;
    };

    let t = TempProject::new("rss");
    std::fs::create_dir_all(t.root.join("doc")).unwrap();
    t.write("doc/big.txt", &vec![b'x'; 64 * 1024]);
    for i in 0..SEARCH_FILES {
        t.write(
            &format!("docs/f{i:03}.txt"),
            b"needle synthetic line\npadding\n",
        );
    }

    let mut journal = JournalHandle::open(&t.journal_dir, ACCOUNT, &t.root).unwrap();
    let peak_records = journal_workload(&t.root, &mut journal);
    let final_records = journal.edits().len();

    let filter = IncludeFilter::allow_all();
    let limits = SearchLimits::default();
    let overlay: BTreeMap<PathBuf, String> = BTreeMap::new();
    let cancel = AtomicBool::new(false);
    let outcome = find(&SearchRequest {
        root: &t.root,
        query: "needle",
        mode: SearchMode::Literal,
        overlay: &overlay,
        include: &filter,
        limits: &limits,
        cancel: &cancel,
        generation: 1,
    })
    .unwrap();

    let after_kib = rss_kib().unwrap_or(idle_kib);
    let delta_kib = after_kib.saturating_sub(idle_kib);

    eprintln!(
        "rss-harness: idle={idle_kib} KiB ({:.1} MiB, target < {} MiB) \
         after={after_kib} KiB delta={delta_kib} KiB ({:.1} MiB, target < {} MiB)",
        idle_kib as f64 / 1024.0,
        IDLE_MAX_KIB / 1024,
        delta_kib as f64 / 1024.0,
        DELTA_MAX_KIB / 1024,
    );
    eprintln!(
        "queue-harness: journal peak_records={peak_records} final_records={final_records} cap={} | \
         search total_matches={} retained={} omitted={} limited={}",
        redchats_code_review::MAX_RECORDS,
        outcome.total_matches,
        outcome.matches.len(),
        outcome.omitted_count,
        outcome.limited,
    );

    assert!(
        outcome.total_matches == SEARCH_FILES,
        "search must collect one hit per synthetic file: {}",
        outcome.total_matches
    );
    assert!(
        outcome.matches.len() <= limits.max_retained_matches,
        "retention page {} exceeds cap {}",
        outcome.matches.len(),
        limits.max_retained_matches
    );
    assert_eq!(final_records, 0, "undo cycles must drain the journal");
    assert!(
        idle_kib < IDLE_MAX_KIB,
        "idle RSS {idle_kib} KiB ({:.1} MiB) over {} MiB target",
        idle_kib as f64 / 1024.0,
        IDLE_MAX_KIB / 1024
    );
    assert!(
        delta_kib < DELTA_MAX_KIB,
        "work-delta RSS {delta_kib} KiB ({:.1} MiB) over {} MiB target",
        delta_kib as f64 / 1024.0,
        DELTA_MAX_KIB / 1024
    );
}
