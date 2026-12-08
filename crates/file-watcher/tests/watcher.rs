//! Live-backend integration test.
//!
//! If the platform `notify` backend is unavailable, `Watcher::start` errors
//! and this test logs and passes (documented skip): a missing backend is an
//! environment limitation, not a code failure. Once started, the test
//! requires a `Created` event within the deadline and then a `Modified`
//! event after a write; generous deadlines keep it retry-friendly on slow
//! or heavily loaded machines.

use std::fs;
use std::path::PathBuf;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use redchats_file_watcher::{WatchKind, Watcher};

struct TempDir(PathBuf);

impl TempDir {
    fn new() -> Self {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-file-watcher-test-{}-{nonce}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).expect("create temp dir");
        Self(dir)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// Poll `watcher` until an event for `path` with `kind` shows up or the
/// deadline passes. Returns every event observed along the way.
fn await_kind(watcher: &mut Watcher, path: &std::path::Path, kind: WatchKind) -> bool {
    let deadline = Instant::now() + Duration::from_secs(10);
    while Instant::now() < deadline {
        for event in watcher.poll(Duration::from_millis(200)) {
            if event.path == path && event.kind == kind {
                return true;
            }
        }
    }
    false
}

#[test]
fn create_then_modify_are_observed() {
    let dir = TempDir::new();
    let mut watcher = match Watcher::start(&dir.0) {
        Ok(watcher) => watcher,
        Err(err) => {
            eprintln!("notify backend unavailable, skipping live test: {err}");
            return;
        }
    };
    assert!(watcher.is_watching());

    let file = dir.0.join("hello.txt");
    fs::write(&file, "hello\n").expect("create file");
    assert!(
        await_kind(&mut watcher, &file, WatchKind::Created),
        "no Created event for {file:?} within deadline"
    );

    // Let any create-associated events settle, drain them, then mutate.
    std::thread::sleep(Duration::from_millis(300));
    while !watcher.poll(Duration::ZERO).is_empty() {}
    fs::write(&file, "hello again, longer\n").expect("modify file");
    assert!(
        await_kind(&mut watcher, &file, WatchKind::Modified),
        "no Modified event for {file:?} within deadline"
    );

    watcher.stop();
    assert!(!watcher.is_watching());
}

#[test]
fn missing_root_is_an_error() {
    let missing = std::env::temp_dir().join("redchats-file-watcher-does-not-exist-xyz");
    let _ = fs::remove_dir_all(&missing);
    assert!(Watcher::start(&missing).is_err());
}
