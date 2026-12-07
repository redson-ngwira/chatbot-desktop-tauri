//! Sandbox argv planning (spec §8, RP-I4/G-13): bwrap and Seatbelt.

use super::super::Backend;
use super::super::programs::{self, PlannedCommand};
use super::super::seatbelt;
use super::error::{SandboxError, unavailable, validate_absolute};
use super::probe::{fixed_path, path_text};
use std::path::{Path, PathBuf};
/// Baseline scratch tmpfs size (spec §8).
pub const TMPFS_BYTES: u64 = 256 * 1024 * 1024;
const RO_SYSTEM_BINDS: [&str; 4] = ["/usr", "/lib", "/lib64", "/bin"];
/// Bound root: read-only, or writable snapshot root (RP-I5 shape).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Invocation {
    pub writable: bool,
    pub root: PathBuf,
    pub scratch: PathBuf,
}
impl Invocation {
    pub fn readonly(root: impl Into<PathBuf>, scratch: impl Into<PathBuf>) -> Self {
        Self {
            writable: false,
            root: root.into(),
            scratch: scratch.into(),
        }
    }
    pub fn writable(snapshot_root: impl Into<PathBuf>, scratch: impl Into<PathBuf>) -> Self {
        Self {
            writable: true,
            root: snapshot_root.into(),
            scratch: scratch.into(),
        }
    }
}
fn push_bind(argv: &mut Vec<String>, flag: &str, path: &str) {
    argv.extend([flag.to_owned(), path.to_owned(), path.to_owned()]);
}
/// Full Linux bwrap argv baseline (spec §8, RP-I4/G-13). Read-only
/// execs the pinned program directly; writable uses the fixed POSIX
/// `sh` bootstrap with program+args purely positional.
pub fn plan_bwrap(
    bwrap: &Path,
    invocation: &Invocation,
    command: &PlannedCommand,
) -> Result<Vec<String>, SandboxError> {
    validate_absolute(&invocation.root)?;
    validate_absolute(&invocation.scratch)?;
    programs::validate_args(&command.args)?;
    if command.program.to_string_lossy().contains('\0') {
        return Err(SandboxError::InvalidProgram(
            programs::ProgramError::Traversal(path_text(&command.program)),
        ));
    }
    let mut argv = vec![path_text(bwrap)];
    argv.extend(
        [
            "--unshare-all",
            "--unshare-user",
            "--unshare-pid",
            "--unshare-net",
            "--die-with-parent",
            "--new-session",
            "--cap-drop",
            "ALL",
            "--clearenv",
            "--setenv",
            "PATH",
        ]
        .iter()
        .map(|s| s.to_string()),
    );
    argv.push(fixed_path());
    for dir in RO_SYSTEM_BINDS {
        push_bind(&mut argv, "--ro-bind", dir);
    }
    let root = path_text(&invocation.root);
    push_bind(
        &mut argv,
        if invocation.writable {
            "--bind"
        } else {
            "--ro-bind"
        },
        &root,
    );
    argv.extend([
        "--size".to_owned(),
        TMPFS_BYTES.to_string(),
        "--tmpfs".to_owned(),
        path_text(&invocation.scratch),
        "--chdir".to_owned(),
        root,
        "--".to_owned(),
    ]);
    if invocation.writable {
        argv.extend(command.shell_positional_argv());
    } else {
        argv.push(path_text(&command.program));
        argv.extend(command.args.iter().cloned());
    }
    Ok(argv)
}
/// Seatbelt argv via `seatbelt::plan_argv`, gated on a passing probe:
/// without one no spawn shape is produced at all.
pub fn plan_seatbelt_argv(
    invocation: &Invocation,
    command: &PlannedCommand,
    probe_passed: bool,
) -> Result<Vec<String>, SandboxError> {
    validate_absolute(&invocation.root)?;
    validate_absolute(&invocation.scratch)?;
    programs::validate_args(&command.args)?;
    if !probe_passed {
        return Err(unavailable(
            Backend::Seatbelt,
            "Seatbelt functional probe did not pass; no checks run".to_owned(),
        ));
    }
    let profile = if invocation.writable {
        seatbelt::profile_writable(std::slice::from_ref(&invocation.root), &invocation.scratch)?
    } else {
        seatbelt::profile_readonly(&invocation.scratch)?
    };
    Ok(seatbelt::plan_argv(
        &profile,
        &command.program,
        &command.args,
    ))
}
