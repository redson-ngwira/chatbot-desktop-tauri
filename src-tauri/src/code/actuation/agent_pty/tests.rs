//! RP-U12 acceptance fixtures: scripted REPL shell, foreign-run
//! refusal, readiness reasons never fabricated as exit, and the
//! dev-server job walkthrough. Live spawn runs against the real
//! backend (terminal public API) on unix.

use super::*;
use std::collections::HashMap;
use std::path::PathBuf;

/// Scripted fake backend: replies queued per exact written input.
struct ScriptedHandle {
    replies: HashMap<Vec<u8>, Vec<Vec<u8>>>,
    pending: VecDeque<Vec<u8>>,
    written: Vec<Vec<u8>>,
    wait: Option<Option<i32>>,
    interrupted: bool,
    closed: bool,
}

impl AgentPtyHandle for ScriptedHandle {
    fn write(&mut self, bytes: &[u8]) -> Result<(), String> {
        self.written.push(bytes.to_vec());
        if bytes == [0x03] {
            self.interrupted = true;
            return Ok(());
        }
        if let Some(chunks) = self.replies.get(bytes) {
            for chunk in chunks {
                self.pending.push_back(chunk.clone());
            }
        }
        Ok(())
    }
    fn poll_output(&mut self) -> Vec<u8> {
        let mut out = Vec::new();
        while let Some(chunk) = self.pending.pop_front() {
            out.extend(chunk);
        }
        out
    }
    fn try_wait(&mut self) -> Option<Option<i32>> {
        self.wait
    }
    fn interrupt_foreground(&mut self) -> Result<(), String> {
        self.write(&[0x03])
    }
    fn close(&mut self) -> Result<Option<i32>, String> {
        self.closed = true;
        Ok(self.wait.flatten())
    }
}

struct ScriptedBackend {
    handle: ScriptedHandle,
}

impl AgentPtyBackend for ScriptedBackend {
    fn spawn(&self, _cwd: &std::path::Path) -> Result<Box<dyn AgentPtyHandle>, String> {
        // Clone script state into a fresh handle per spawn.
        Ok(Box::new(ScriptedHandle {
            replies: self.handle.replies.clone(),
            pending: self.handle.pending.clone(),
            written: Vec::new(),
            wait: self.handle.wait,
            interrupted: false,
            closed: false,
        }))
    }
}

fn scripted(replies: Vec<(&[u8], Vec<&[u8]>)>, wait: Option<Option<i32>>) -> ScriptedBackend {
    let mut map = HashMap::new();
    for (input, chunks) in replies {
        map.insert(
            input.to_vec(),
            chunks.iter().map(|c| c.to_vec()).collect::<Vec<_>>(),
        );
    }
    ScriptedBackend {
        handle: ScriptedHandle {
            replies: map,
            pending: VecDeque::new(),
            written: Vec::new(),
            wait,
            interrupted: false,
            closed: false,
        },
    }
}

fn project() -> PathBuf {
    PathBuf::from("/tmp/agent-pty-project")
}

#[test]
fn repl_fixture_retained_ne_consumed_and_readiness_reasons() {
    // REPL fixture (RP-U12 acceptance): prompt discipline via a
    // scripted shell — prompt marker ⇒ inferred_idle, never exit.
    let backend = scripted(
        vec![(b"1+1\r", vec![b"agent> 1+1\r\n2\r\nagent> ".as_slice()])],
        None,
    );
    let mut store = AgentPtyStore::new();
    let session = store.open(&backend, "acct", project(), "run-1", 0).unwrap();
    assert_eq!((session.cols, session.rows), (120, 40));
    assert!(session.id.starts_with("agentpty-1-"));

    // Fixed size: model resize refused by construction.
    assert!(store.resize(&session, 80, 24).is_err());

    store.send(&session, "1+1", 10).unwrap();
    let ready = store
        .readiness(&session, Some("agent>"), 20, false)
        .unwrap();
    assert_eq!(
        ready,
        AgentPtyReadiness::Ready {
            reason: ReadinessReason::InferredIdle
        }
    );

    // Retained ≠ consumed: read_new advances the offset, the
    // retained page still shows the whole exchange.
    let fresh = store.read_new(&session, 30).unwrap();
    assert!(fresh.text.contains('2'), "{}", fresh.text);
    let again = store.read_new(&session, 40).unwrap();
    assert_eq!(again.text, "", "consumed output is not re-read");
    let page = store.read_page(&session, 2, 50).unwrap();
    assert!(
        page.text.contains('2'),
        "retained keeps history: {}",
        page.text
    );

    // Deadline while busy reads timeout — still never "exited".
    let waiting = scripted(vec![], None);
    let mut store2 = AgentPtyStore::new();
    let s2 = store2
        .open(&waiting, "acct", project(), "run-1", 0)
        .unwrap();
    assert_eq!(
        store2.readiness(&s2, None, 10, true).unwrap(),
        AgentPtyReadiness::Ready {
            reason: ReadinessReason::Timeout
        }
    );
    assert_eq!(
        store2.readiness(&s2, None, 10, false).unwrap(),
        AgentPtyReadiness::Busy
    );
    // Silence ⇒ inferred_idle, NEVER a fabricated exit.
    assert_eq!(
        store2.readiness(&s2, None, 10_000, false).unwrap(),
        AgentPtyReadiness::Ready {
            reason: ReadinessReason::InferredIdle
        }
    );
}

#[test]
fn foreign_run_id_refused_on_every_op() {
    let backend = scripted(vec![], None);
    let mut store = AgentPtyStore::new();
    let session = store.open(&backend, "acct", project(), "run-1", 0).unwrap();
    let mut foreign = session.clone();
    foreign.run = "run-2".into();
    assert_eq!(
        store.send(&foreign, "echo hi", 0).unwrap_err(),
        ActuationError::ForeignRun
    );
    assert_eq!(
        store.read_new(&foreign, 0).unwrap_err(),
        ActuationError::ForeignRun
    );
    assert_eq!(
        store.close(&foreign).unwrap_err(),
        ActuationError::ForeignRun
    );
    // The real entry survives the refused foreign ops untouched.
    assert_eq!(store.len(), 1);
    assert!(store.close(&session).is_ok());
    assert!(store.is_empty());
    // Unknown id is NotFound, distinct from Foreign.
    assert_eq!(
        store.read_new(&session, 0).unwrap_err(),
        ActuationError::NotFound
    );
}

#[test]
fn dev_server_job_walkthrough_scripted_backend() {
    // Acceptance scenario (RP-U12): a foreground dev server that
    // never exits and never prompts. Readiness comes from output
    // + probe confirmation; the URL hands off only once probed;
    // interrupt ≠ close; close awaits and removes.
    let backend = scripted(
        vec![(
            b"npm run dev\r",
            vec![b"  ready in 120 ms\r\n  Local:   http://localhost:5173/\r\n".as_slice()],
        )],
        None,
    );
    let mut store = AgentPtyStore::new();
    let session = store.open(&backend, "acct", project(), "run-7", 0).unwrap();
    store.send(&session, "npm run dev", 10).unwrap();
    // First poll drains the freshly arrived output (idle clock
    // resets at drain), so readiness is still Busy at that instant…
    assert_eq!(
        store.readiness(&session, None, 10_000, false).unwrap(),
        AgentPtyReadiness::Busy
    );
    // …and only after ≥500 ms of output silence does it read
    // inferred_idle — no prompt marker, no exit, never fabricated.
    let ready = store.readiness(&session, None, 10_600, false).unwrap();
    assert_eq!(
        ready,
        AgentPtyReadiness::Ready {
            reason: ReadinessReason::InferredIdle
        }
    );
    let observed = store.read_page(&session, 4, 10_601).unwrap();
    let candidates = dev_server_url_candidates(&observed.text);
    assert_eq!(candidates, ["http://localhost:5173"]);
    // Unprobed candidates are not readiness; probe confirms.
    assert_eq!(confirm_dev_server_url(&candidates[0], &|_| false), None);
    assert_eq!(
        confirm_dev_server_url(&candidates[0], &|u| u.ends_with(":5173")).as_deref(),
        Some("http://localhost:5173")
    );
    // Interrupt the foreground job; the PTY session stays open.
    assert_eq!(
        store.interrupt(&session, 11_000).unwrap(),
        InterruptOutcome::ForegroundInterrupted
    );
    assert_eq!(store.len(), 1);
    // Awaited close terminates and removes the entry.
    assert!(store.close(&session).is_ok());
    assert!(store.is_empty());
}

#[test]
fn spawn_failure_rolls_back_reservation() {
    struct FailingBackend;
    impl AgentPtyBackend for FailingBackend {
        fn spawn(&self, _cwd: &std::path::Path) -> Result<Box<dyn AgentPtyHandle>, String> {
            Err("no shell".into())
        }
    }
    let mut store = AgentPtyStore::new();
    let err = store
        .open(&FailingBackend, "acct", project(), "run-1", 0)
        .unwrap_err();
    assert!(matches!(err, ActuationError::Backend { .. }), "{err}");
    assert!(store.is_empty(), "rollback leaves no half-open entry");
}

#[cfg(unix)]
#[test]
fn real_spawn_echo_roundtrip_via_terminal_public_api() {
    // Live leg: real shell through `terminal::process` (public
    // API; terminal/** untouched). Poll bounded; never asserted
    // as exited from silence.
    let dir = std::env::temp_dir().join(format!("redchats-agent-pty-test-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let mut store = AgentPtyStore::new();
    let session = store
        .open(&RealAgentPtyBackend, "acct", dir.clone(), "run-live", 0)
        .unwrap();
    store.send(&session, "echo agent-pty-ok", 1).unwrap();
    let mut text = String::new();
    for step in 0..150 {
        let page = store.read_new(&session, 2 + step).unwrap();
        text.push_str(&page.text);
        if text.contains("agent-pty-ok") {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(20));
    }
    assert!(text.contains("agent-pty-ok"), "echo output seen: {text:?}");
    let info = store.info(&session, None, 10_000).unwrap();
    assert!(!info.exited, "live shell must not read exited from silence");
    assert!(store.close(&session).is_ok());
    let _ = std::fs::remove_dir_all(&dir);
}
