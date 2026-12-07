//! Functional runner probes (RP-I2) and the fixed in-sandbox `PATH`.

use super::super::programs;
use super::super::seatbelt;
use std::io;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
/// RP-I2 functional-probe budget.
pub const PROBE_TIMEOUT: Duration = Duration::from_secs(3);
/// Fixed in-sandbox `PATH` from pinned prefixes (RP-I8).
pub fn fixed_path() -> String {
    let joined = programs::system_prefixes()
        .iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect::<Vec<_>>()
        .join(":");
    if joined.is_empty() {
        "/usr/local/bin:/usr/bin:/bin".to_owned()
    } else {
        joined
    }
}
pub(super) fn path_text(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}
/// RP-I2 probe argv: a real bwrap execution, never a path check.
pub fn probe_argv(bwrap: &Path) -> Vec<String> {
    vec![
        path_text(bwrap),
        "--".to_owned(),
        "/usr/bin/true".to_owned(),
    ]
}
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProbeOutcome {
    pub passed: bool,
    pub reason: String,
}
fn run_with_timeout(argv: &[String], timeout: Duration) -> Result<bool, io::Error> {
    if argv.is_empty() {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "empty argv"));
    }
    let mut child = Command::new(&argv[0])
        .args(&argv[1..])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .env_clear()
        .spawn()?;
    let deadline = Instant::now() + timeout;
    loop {
        match child.try_wait()? {
            Some(status) => return Ok(status.success()),
            None if Instant::now() >= deadline => {
                let _ = child.kill();
                let _ = child.wait();
                return Ok(false);
            }
            None => std::thread::sleep(Duration::from_millis(10)),
        }
    }
}
fn probe_outcome(argv: &[String], label: &str) -> ProbeOutcome {
    match run_with_timeout(argv, PROBE_TIMEOUT) {
        Ok(true) => ProbeOutcome {
            passed: true,
            reason: format!("{label} functional probe passed"),
        },
        Ok(false) => ProbeOutcome {
            passed: false,
            reason: format!("{label} functional probe exited non-zero or timed out"),
        },
        Err(e) => ProbeOutcome {
            passed: false,
            reason: format!("{label} functional probe could not run: {e}"),
        },
    }
}
/// Functional bwrap probe (RP-I2): `bwrap -- /usr/bin/true` in budget.
pub fn probe_bwrap(bwrap: &Path) -> ProbeOutcome {
    probe_outcome(&probe_argv(bwrap), "bwrap")
}
/// Functional Seatbelt probe (RP-I2/I5). A pass does **not** promote
/// macOS enforcement this wave (B-MAC; `enforcement_for` freezes
/// `unavailable-by-policy`) — it only gates [`super::plan_seatbelt_argv`].
pub fn probe_seatbelt(sandbox_exec: &Path, scratch: &Path) -> ProbeOutcome {
    let Ok(profile) = seatbelt::profile_readonly(scratch) else {
        return ProbeOutcome {
            passed: false,
            reason: "Seatbelt probe profile rejected".into(),
        };
    };
    let mut argv = seatbelt::plan_argv(&profile, Path::new("/usr/bin/true"), &[]);
    argv[0] = path_text(sandbox_exec);
    probe_outcome(&argv, "Seatbelt")
}
