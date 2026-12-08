use super::process;
use super::session::{
    CloseOutcome, PhaseView, SessionError, SessionInfo, TerminalRegistry, parse_wire,
};
use serde::Serialize;
use std::path::{Path, PathBuf};

/// `terminal_start` result (RP-F9a shape).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalStartDto {
    /// Opaque owner-scoped wire id (`term-<generation>-<digest16>`).
    pub session_id: String,
    pub shell_id: String,
    /// Shell path only — never argv/env (RP-I9 logging discipline).
    pub shell_path: PathBuf,
    pub cols: u16,
    pub rows: u16,
}

/// `terminal_write` result.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalWriteDto {
    pub bytes_written: usize,
}

/// `terminal_resize` result (echoes the clamped size actually set).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalResizeDto {
    pub cols: u16,
    pub rows: u16,
}

/// `terminal_close` result: `draining` (first close, graceful) or
/// `forced`/`removed` (second close / already exited).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalCloseDto {
    pub outcome: &'static str,
}

/// One `terminal_list` entry (RP-F9a shape).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalInfoDto {
    pub session_id: String,
    pub shell_id: String,
    pub shell_path: PathBuf,
    /// `alive` | `draining` | `exited` | `closed`.
    pub phase: &'static str,
    pub visible: bool,
    pub cols: u16,
    pub rows: u16,
    pub transcript_bytes: usize,
    pub dropped_progress_chunks: u64,
}

fn phase_name(phase: &PhaseView) -> &'static str {
    match phase {
        PhaseView::Alive => "alive",
        PhaseView::Draining => "draining",
        PhaseView::Exited { .. } => "exited",
        PhaseView::Closed => "closed",
    }
}

fn info_dto(info: &SessionInfo) -> TerminalInfoDto {
    TerminalInfoDto {
        session_id: info.wire_id.clone(),
        shell_id: info.shell_id.clone(),
        shell_path: info.shell_path.clone(),
        phase: phase_name(&info.phase),
        visible: info.visible,
        cols: info.cols,
        rows: info.rows,
        transcript_bytes: info.transcript_bytes,
        dropped_progress_chunks: info.dropped_progress_chunks,
    }
}

fn report<T>(result: Result<T, SessionError>) -> Result<T, String> {
    result.map_err(|e| e.to_string())
}

/// `terminal_start(owner, project, cols, rows)` — host-resolved owner
/// and project root (see module wiring contract). Returns the
/// owner-scoped id `(owner, project, generation)` in wire form.
pub fn terminal_start(
    registry: &TerminalRegistry,
    owner: &str,
    project: &Path,
    cols: u16,
    rows: u16,
) -> Result<TerminalStartDto, String> {
    let id = report(registry.start(owner, project, cols, rows))?;
    let (cols, rows) = process::clamp_size(cols, rows);
    let info = registry
        .list(owner, project)
        .into_iter()
        .find(|i| i.id == id)
        .ok_or_else(|| "terminal session vanished after start".to_owned())?;
    Ok(TerminalStartDto {
        session_id: id.wire(),
        shell_id: info.shell_id,
        shell_path: info.shell_path,
        cols,
        rows,
    })
}

/// `terminal_write(owner, session_id, data)` — user input only;
/// `data` is the exact string the frontend sends (control bytes for
/// Ctrl-C etc. travel as their JSON string escapes).
pub fn terminal_write(
    registry: &TerminalRegistry,
    owner: &str,
    project: &Path,
    session_id: &str,
    data: &str,
) -> Result<TerminalWriteDto, String> {
    let id = report(parse_wire(owner, project, session_id))?;
    let bytes_written = report(registry.write(owner, &id, data.as_bytes()))?;
    Ok(TerminalWriteDto { bytes_written })
}

/// `terminal_resize(owner, session_id, cols, rows)` — clamped to
/// 2..=500 × 2..=300; unknown/foreign ids are errors.
pub fn terminal_resize(
    registry: &TerminalRegistry,
    owner: &str,
    project: &Path,
    session_id: &str,
    cols: u16,
    rows: u16,
) -> Result<TerminalResizeDto, String> {
    let id = report(parse_wire(owner, project, session_id))?;
    report(registry.resize(owner, &id, cols, rows))?;
    let (cols, rows) = process::clamp_size(cols, rows);
    Ok(TerminalResizeDto { cols, rows })
}

/// `terminal_close(owner, session_id)` — first call drains, second
/// forces (RP-F10 adaptation); already-exited sessions report
/// `removed`.
pub fn terminal_close(
    registry: &TerminalRegistry,
    owner: &str,
    project: &Path,
    session_id: &str,
) -> Result<TerminalCloseDto, String> {
    let id = report(parse_wire(owner, project, session_id))?;
    let outcome = report(registry.close(owner, &id))?;
    Ok(TerminalCloseDto {
        outcome: match outcome {
            CloseOutcome::Draining => "draining",
            CloseOutcome::Forced => "forced",
            CloseOutcome::RemovedAfterExit => "removed",
        },
    })
}

/// `terminal_list(owner, project)` — the caller's sessions only,
/// including hidden-but-live ones (`visible: false`).
pub fn terminal_list(
    registry: &TerminalRegistry,
    owner: &str,
    project: &Path,
) -> Result<Vec<TerminalInfoDto>, String> {
    if !project.is_absolute() || !project.is_dir() {
        return Err(SessionError::InvalidProject(project.to_path_buf()).to_string());
    }
    Ok(registry.list(owner, project).iter().map(info_dto).collect())
}

/// `terminal_poll_output` result: drained progress chunks joined
/// and lossy-decoded once (chunks may split UTF-8 sequences).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalPollDto {
    pub text: String,
    pub chunk_count: usize,
    pub dropped_progress_chunks: u64,
    pub transcript_omitted_bytes: u64,
    pub reader_done: bool,
    pub phase: &'static str,
}

/// Drain up to `max_chunks` queued output chunks (default 32,
/// clamped 1..=256). Foreign/unknown ids are errors (scoping is
/// re-verified host-side on every op, as for every terminal pin).
pub fn terminal_poll_output(
    registry: &TerminalRegistry,
    owner: &str,
    project: &Path,
    session_id: &str,
    max_chunks: Option<usize>,
) -> Result<TerminalPollDto, String> {
    let id = report(parse_wire(owner, project, session_id))?;
    let cap = max_chunks.unwrap_or(32).clamp(1, 256);
    let batch = report(registry.poll_output(owner, &id, cap))?;
    let chunk_count = batch.chunks.len();
    let joined: Vec<u8> = batch.chunks.into_iter().flatten().collect();
    Ok(TerminalPollDto {
        text: String::from_utf8_lossy(&joined).into_owned(),
        chunk_count,
        dropped_progress_chunks: batch.dropped_progress_chunks,
        transcript_omitted_bytes: batch.transcript_omitted_bytes,
        reader_done: batch.reader_done,
        phase: phase_name(&batch.phase),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp_project(tag: &str) -> PathBuf {
        static COUNTER: AtomicU64 = AtomicU64::new(0);
        let n = COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "redchats-terminal-mod-{tag}-{}-{n}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    #[cfg(unix)]
    fn delegate_round_trip_and_foreign_refusal() {
        let project = temp_project("roundtrip");
        let registry = TerminalRegistry::new();
        let started = terminal_start(&registry, "acct-1", &project, 80, 24).unwrap();
        assert!(started.session_id.starts_with("term-"));
        assert_eq!((started.cols, started.rows), (80, 24));
        // Foreign owner cannot even parse the id against its scope.
        assert!(
            terminal_write(
                &registry,
                "acct-2",
                &project,
                &started.session_id,
                "echo pwned\n"
            )
            .is_err()
        );
        let written = terminal_write(
            &registry,
            "acct-1",
            &project,
            &started.session_id,
            "echo delegate-marker\n",
        )
        .unwrap();
        assert!(written.bytes_written > 0);
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
        loop {
            let listed = terminal_list(&registry, "acct-1", &project).unwrap();
            assert_eq!(listed.len(), 1);
            let id = parse_wire("acct-1", &project, &started.session_id).unwrap();
            if registry
                .transcript("acct-1", &id)
                .unwrap_or_default()
                .windows(15)
                .any(|w| w == b"delegate-marker")
            {
                break;
            }
            assert!(std::time::Instant::now() < deadline);
            std::thread::sleep(std::time::Duration::from_millis(25));
        }
        // poll_output drains the echo output as joined lossy text.
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
        let mut seen = String::new();
        while std::time::Instant::now() < deadline {
            let batch = terminal_poll_output(
                &registry,
                "acct-1",
                &project,
                &started.session_id,
                None,
            )
            .unwrap();
            seen.push_str(&batch.text);
            assert_eq!(batch.phase, "alive");
            if seen.contains("delegate-marker") {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(25));
        }
        assert!(
            seen.contains("delegate-marker"),
            "poll_output never delivered echo text: {seen:?}"
        );
        // A second poll after drain returns no repeated text.
        let again = terminal_poll_output(
            &registry,
            "acct-1",
            &project,
            &started.session_id,
            None,
        )
        .unwrap();
        assert!(!again.text.contains("delegate-marker"));
        let resized =
            terminal_resize(&registry, "acct-1", &project, &started.session_id, 9999, 1).unwrap();
        assert_eq!((resized.cols, resized.rows), (500, 2));
        let closed = terminal_close(&registry, "acct-1", &project, &started.session_id).unwrap();
        assert!(matches!(closed.outcome, "draining" | "removed"));
        let _ = registry.force_shutdown();
        let _ = std::fs::remove_dir_all(&project);
    }
}
