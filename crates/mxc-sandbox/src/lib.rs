//! macOS MXC-style sandbox plan (`sandbox-exec` / Seatbelt profiles).
//!
//! This crate is the plan layer for a macOS sandbox backend. Building a
//! plan is a pure function: same policy + command words, same argv, no
//! filesystem, environment or process access. Execution is fail-closed:
//! [`run_mxc`] only ever spawns anything under
//! `#[cfg(target_os = "macos")]`, and on every other OS it returns
//! [`MxcError::UnsupportedPlatform`] without running the command directly.
//! There is deliberately no unsandboxed fallback.
//!
//! # Argv convention (our defined interface)
//!
//! [`build_plan`] returns a [`MxcPlan`] where:
//!
//! - `program` is the logical backend name, always `"mxc"` for plans built
//!   here. It is *not* a spawnable binary name.
//! - `args` is the complete argv, starting with the launcher:
//!   `["sandbox-exec", "-p", <profile>, "--", ...command]`.
//! - `command` is the original command words, duplicated verbatim after
//!   the `"--"` separator in `args`.
//!
//! On macOS, [`run_mxc`] validates that shape (see `validate_plan` in the
//! source) and spawns the hard-coded `/usr/bin/sandbox-exec` — never a
//! `PATH` lookup informed by plan data — with `args[1..]`.
//!
//! # Profile construction
//!
//! The SBPL profile string is built deterministically:
//! `(version 1)(allow default)`, then `(deny network*)` iff
//! `network_allowed` is false, then one
//! `(allow file-write* (subpath "<p>"))` per writable path (de-duplicated,
//! sorted), then one `(allow file-read* (subpath "<p>"))` per read-only
//! path (de-duplicated, sorted). Paths are used exactly as supplied (no
//! canonicalization). A path that could break out of the quoted SBPL
//! string — containing `"`, `\`, a newline/carriage return, or an empty /
//! non-UTF-8 value — is rejected with [`MxcError::ProfileEscape`] rather
//! than escaped, so a policy path can never inject extra profile rules.
//!
//! # Verification status (per-OS honesty)
//!
//! Following the repo evidence definitions (a claim is *verified* on an
//! OS column only where the named probe actually executed on that OS):
//!
//! - **Linux: not applicable / unverified for this crate.** This is a
//!   macOS backend; on Linux only the pure plan builder is exercised by
//!   tests, and [`run_mxc`] returns `UnsupportedPlatform` without
//!   spawning anything.
//! - **macOS: implemented-unverified.** The
//!   `#[cfg(target_os = "macos")]` spawn path is written but has never
//!   been executed on macOS in this change (it was developed on a Linux
//!   host). It must not be described as verified until
//!   `cargo test -p redchats-mxc-sandbox` passes on a macOS host,
//!   including the cfg-gated live `echo` run.
//! - **Windows: not applicable.** No Windows execution path exists here.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Logical backend name stored in [`MxcPlan::program`] by [`build_plan`].
const MXC_PROGRAM: &str = "mxc";
/// Launcher recorded as `args[0]` in every built plan.
const SANDBOX_EXEC: &str = "sandbox-exec";

/// What a macOS-sandboxed command may touch.
///
/// `network_allowed: false` is the fail-closed default (`Default`):
/// plans built from it carry `(deny network*)` in the profile.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct MxcPolicy {
    pub network_allowed: bool,
    pub writable: Vec<PathBuf>,
    pub read_only: Vec<PathBuf>,
}

/// A fully-resolved MXC-style invocation: logical program name, complete
/// argv (launcher first; see crate docs), and the original command words.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MxcPlan {
    /// Logical backend name (`"mxc"` for built plans); not spawnable.
    pub program: String,
    /// Complete argv: `["sandbox-exec", "-p", <profile>, "--", ...command]`.
    pub args: Vec<String>,
    /// Original command words, verbatim after `"--"` in `args`.
    pub command: Vec<String>,
}

/// Captured result of a macOS `sandbox-exec` run. `code` is the child's
/// exit code, or `None` if it was terminated by a signal.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MxcOutput {
    pub stdout: Vec<u8>,
    pub stderr: Vec<u8>,
    pub code: Option<i32>,
}

impl MxcOutput {
    pub fn stdout_lossy(&self) -> String {
        String::from_utf8_lossy(&self.stdout).into_owned()
    }

    pub fn stderr_lossy(&self) -> String {
        String::from_utf8_lossy(&self.stderr).into_owned()
    }
}

/// Why building or running an MXC plan did not happen. Every variant
/// means *nothing was executed* on this call's behalf.
#[derive(Debug, Error)]
pub enum MxcError {
    /// This OS has no MXC/`sandbox-exec` execution path in this crate.
    /// Returned before any spawn attempt on non-macOS hosts; there is
    /// deliberately no fallback to running the command directly.
    #[error("mxc sandbox execution is unsupported on {os}")]
    UnsupportedPlatform { os: &'static str },

    /// A policy path could inject into / break the generated SBPL
    /// profile (contains `"`, `\`, `\n` or `\r`, or is empty/non-UTF-8).
    /// Rejected outright rather than escaped.
    #[error("path cannot be embedded safely in a sandbox profile: {path:?}")]
    ProfileEscape { path: PathBuf },

    /// The plan does not have the shape [`build_plan`] produces
    /// (program/argv/command mismatch), so [`run_mxc`] refuses to run it.
    #[error("invalid mxc plan: {reason}")]
    InvalidPlan { reason: String },

    /// macOS only: `sandbox-exec` was validated but spawning it failed.
    #[error("failed to spawn sandbox-exec: {source}")]
    Spawn {
        #[source]
        source: std::io::Error,
    },
}

/// Whether this build can execute MXC plans on the current OS.
///
/// `true` only under `#[cfg(target_os = "macos")]`; this says nothing
/// about whether a run was ever verified (see crate docs: macOS is
/// implemented-unverified until exercised on a macOS host).
pub fn supported() -> bool {
    cfg!(target_os = "macos")
}

/// Build the MXC plan for `command_words` under `policy`.
///
/// Pure: no filesystem, environment or process access. Returns
/// [`MxcError::ProfileEscape`] if any writable/read-only path cannot be
/// embedded safely in the generated profile. See the crate docs for the
/// exact argv and profile conventions.
pub fn build_plan(policy: &MxcPolicy, command_words: &[String]) -> Result<MxcPlan, MxcError> {
    let profile = profile_for(policy)?;
    let mut args = vec![
        SANDBOX_EXEC.to_owned(),
        "-p".to_owned(),
        profile,
        "--".to_owned(),
    ];
    args.extend(command_words.iter().cloned());
    Ok(MxcPlan {
        program: MXC_PROGRAM.to_owned(),
        args,
        command: command_words.to_vec(),
    })
}

/// Deterministic SBPL profile string for `policy` (see crate docs).
fn profile_for(policy: &MxcPolicy) -> Result<String, MxcError> {
    let mut profile = String::from("(version 1)(allow default)");
    if !policy.network_allowed {
        profile.push_str("(deny network*)");
    }
    for path in checked_sorted(&policy.writable)? {
        profile.push_str(&format!("(allow file-write* (subpath \"{path}\"))"));
    }
    for path in checked_sorted(&policy.read_only)? {
        profile.push_str(&format!("(allow file-read* (subpath \"{path}\"))"));
    }
    Ok(profile)
}

/// Validate one path for embedding in a quoted SBPL `(subpath "...")`.
fn checked_path(path: &Path) -> Result<String, MxcError> {
    let reject = |path: &Path| MxcError::ProfileEscape {
        path: path.to_path_buf(),
    };
    let Some(text) = path.to_str() else {
        return Err(reject(path));
    };
    if text.is_empty()
        || text.contains('"')
        || text.contains('\\')
        || text.contains('\n')
        || text.contains('\r')
    {
        return Err(reject(path));
    }
    Ok(text.to_owned())
}

/// Checked paths, de-duplicated and sorted for a deterministic profile.
fn checked_sorted(paths: &[PathBuf]) -> Result<Vec<String>, MxcError> {
    let mut checked = BTreeSet::new();
    for path in paths {
        checked.insert(checked_path(path)?);
    }
    Ok(checked.into_iter().collect())
}

/// Shape check applied before any macOS spawn: the plan must be exactly
/// what [`build_plan`] produces. Compiled on macOS, and under `test` on
/// every OS so the check itself is exercised on this Linux host too.
#[cfg(any(target_os = "macos", test))]
fn validate_plan(plan: &MxcPlan) -> Result<(), MxcError> {
    let invalid = |reason: &str| MxcError::InvalidPlan {
        reason: reason.to_owned(),
    };
    if plan.program != MXC_PROGRAM {
        return Err(invalid("program is not \"mxc\""));
    }
    if plan.args.len() < 4
        || plan.args[0] != SANDBOX_EXEC
        || plan.args[1] != "-p"
        || plan.args[3] != "--"
    {
        return Err(invalid(
            "args is not [\"sandbox-exec\", \"-p\", <profile>, \"--\", ...command]",
        ));
    }
    if plan.args[4..] != plan.command[..] {
        return Err(invalid("command does not match the words after \"--\""));
    }
    Ok(())
}

/// Run `plan` under `sandbox-exec`, capturing stdout/stderr.
///
/// macOS only: validates the plan shape, then spawns the hard-coded
/// `/usr/bin/sandbox-exec` with `plan.args[1..]`. A non-zero child exit
/// is `Ok` output with `code: Some(n)`, not an `Err`.
///
/// On every non-macOS OS this returns
/// [`MxcError::UnsupportedPlatform`] and spawns nothing — the command is
/// never run directly as an unsandboxed fallback.
pub fn run_mxc(plan: &MxcPlan) -> Result<MxcOutput, MxcError> {
    #[cfg(target_os = "macos")]
    {
        run_mxc_macos(plan)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = plan;
        Err(MxcError::UnsupportedPlatform {
            os: std::env::consts::OS,
        })
    }
}

/// macOS spawn path. Written but implemented-unverified: never executed
/// on a macOS host in this change (see crate docs). The launcher path is
/// hard-coded (`/usr/bin/sandbox-exec`, never `PATH`) following the repo
/// security maps; plan data only ever reaches it after `validate_plan`.
#[cfg(target_os = "macos")]
fn run_mxc_macos(plan: &MxcPlan) -> Result<MxcOutput, MxcError> {
    validate_plan(plan)?;
    let output = std::process::Command::new("/usr/bin/sandbox-exec")
        .args(&plan.args[1..])
        .output()
        .map_err(|source| MxcError::Spawn { source })?;
    Ok(MxcOutput {
        stdout: output.stdout,
        stderr: output.stderr,
        code: output.status.code(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn policy(network_allowed: bool, writable: &[&str], read_only: &[&str]) -> MxcPolicy {
        MxcPolicy {
            network_allowed,
            writable: writable.iter().map(PathBuf::from).collect(),
            read_only: read_only.iter().map(PathBuf::from).collect(),
        }
    }

    fn echo_plan(policy: &MxcPolicy) -> MxcPlan {
        build_plan(policy, &["echo".to_owned(), "hello".to_owned()])
            .expect("test policy paths are profile-safe")
    }

    fn profile(plan: &MxcPlan) -> &str {
        &plan.args[2]
    }

    #[test]
    fn argv_shape_program_args_and_command() {
        let plan = echo_plan(&policy(false, &[], &[]));
        assert_eq!(plan.program, "mxc");
        assert_eq!(plan.args[0], "sandbox-exec");
        assert_eq!(plan.args[1], "-p");
        assert_eq!(plan.args[3], "--");
        assert_eq!(&plan.args[4..], ["echo", "hello"]);
        assert_eq!(plan.command, ["echo", "hello"]);
    }

    #[test]
    fn profile_denies_network_when_disabled() {
        let plan = echo_plan(&policy(false, &[], &[]));
        assert!(profile(&plan).starts_with("(version 1)(allow default)"));
        assert!(
            profile(&plan).contains("(deny network*)"),
            "profile: {}",
            profile(&plan)
        );
    }

    #[test]
    fn profile_omits_network_deny_when_allowed() {
        let plan = echo_plan(&policy(true, &[], &[]));
        assert!(
            !profile(&plan).contains("deny network*"),
            "profile: {}",
            profile(&plan)
        );
    }

    #[test]
    fn profile_writable_and_read_only_subpaths_sorted() {
        let plan = echo_plan(&policy(
            true,
            &["/tmp/b-work", "/tmp/a-work"],
            &["/srv/z-data", "/srv/y-data"],
        ));
        let profile = profile(&plan);
        let write_a = "(allow file-write* (subpath \"/tmp/a-work\"))";
        let write_b = "(allow file-write* (subpath \"/tmp/b-work\"))";
        let read_y = "(allow file-read* (subpath \"/srv/y-data\"))";
        let read_z = "(allow file-read* (subpath \"/srv/z-data\"))";
        let pos = |needle: &str| {
            profile
                .find(needle)
                .unwrap_or_else(|| panic!("{needle} missing from profile: {profile}"))
        };
        assert!(
            pos(write_a) < pos(write_b),
            "writable not sorted: {profile}"
        );
        assert!(pos(read_y) < pos(read_z), "read-only not sorted: {profile}");
        // Writable clauses precede read-only clauses.
        assert!(pos(write_b) < pos(read_y), "clause order wrong: {profile}");
    }

    #[test]
    fn quote_injection_path_is_rejected() {
        let bad = policy(false, &["/tmp/bad\"path"], &[]);
        match build_plan(&bad, &["echo".to_owned()]) {
            Err(MxcError::ProfileEscape { path }) => {
                assert_eq!(path, PathBuf::from("/tmp/bad\"path"));
            }
            other => panic!("expected ProfileEscape, got {other:?}"),
        }
    }

    #[test]
    fn newline_injection_path_is_rejected() {
        let bad = policy(true, &[], &["/srv/bad\npath"]);
        match build_plan(&bad, &["echo".to_owned()]) {
            Err(MxcError::ProfileEscape { path }) => {
                assert_eq!(path, PathBuf::from("/srv/bad\npath"));
            }
            other => panic!("expected ProfileEscape, got {other:?}"),
        }
    }

    #[test]
    fn validate_plan_accepts_built_and_rejects_tampered() {
        let plan = echo_plan(&policy(false, &["/tmp/work"], &[]));
        validate_plan(&plan).expect("built plan must validate");

        let mut wrong_program = plan.clone();
        wrong_program.program = "echo".to_owned();
        assert!(matches!(
            validate_plan(&wrong_program),
            Err(MxcError::InvalidPlan { .. })
        ));

        let mut swapped_command = plan.clone();
        swapped_command.command = vec!["rm".to_owned(), "-rf".to_owned()];
        assert!(matches!(
            validate_plan(&swapped_command),
            Err(MxcError::InvalidPlan { .. })
        ));
    }

    #[test]
    fn policy_and_plan_round_trip_through_json() {
        let policy = policy(false, &["/tmp/work"], &["/srv/data"]);
        let json = serde_json::to_string(&policy).unwrap();
        let back: MxcPolicy = serde_json::from_str(&json).unwrap();
        assert_eq!(back, policy);

        let plan = echo_plan(&policy);
        let json = serde_json::to_string(&plan).unwrap();
        let back: MxcPlan = serde_json::from_str(&json).unwrap();
        assert_eq!(back, plan);
    }

    #[cfg(not(target_os = "macos"))]
    #[test]
    fn unsupported_on_this_host() {
        assert!(!supported());
        let plan = echo_plan(&policy(false, &[], &[]));
        match run_mxc(&plan) {
            Err(MxcError::UnsupportedPlatform { os }) => {
                assert_eq!(os, std::env::consts::OS);
            }
            other => panic!("expected UnsupportedPlatform, got {other:?}"),
        }
    }

    // Live macOS branch: only compiled (and runnable) on a macOS host.
    // On Linux this test is cfg-gated out entirely, so it cannot fail —
    // or falsely pass — here. See the crate docs' verification status.
    #[cfg(target_os = "macos")]
    #[test]
    fn macos_supported_and_echo_runs_sandboxed() {
        assert!(supported());
        let plan = build_plan(
            &policy(false, &[], &[]),
            &["echo".to_owned(), "hello-mxc".to_owned()],
        )
        .expect("test policy paths are profile-safe");
        let output = run_mxc(&plan).expect("sandbox-exec echo must run on macOS");
        assert_eq!(output.code, Some(0), "stderr: {}", output.stderr_lossy());
        assert!(output.stdout_lossy().contains("hello-mxc"));
    }
}
