//! Seatbelt (SBPL) profile generation as pure string logic (RP-I5).
//!
//! The generator is deliberately isolated: Seatbelt is deprecated, so a
//! successor mechanism must slot in behind this module without touching
//! callers. This wave generates and tests profile **text** only — no
//! process is spawned and no enforcement is claimed. Live proof is
//! **[BLOCKED B-MAC]**; enforcement reports `unavailable-by-policy`
//! until verified on macOS (see [`super::enforcement_for`]). The runner
//! (spawning [`SANDBOX_EXEC`] with [`plan_argv`]) is host protocol-wave
//! work behind a functional probe.

use std::fmt;
use std::path::{Path, PathBuf};

/// Hard-coded Seatbelt launcher — never resolved via `PATH` (RP-I5).
pub const SANDBOX_EXEC: &str = "/usr/bin/sandbox-exec";

/// Every profile-generation rejection, as a handleable enum.
#[derive(Debug)]
pub enum SeatbeltError {
    /// Grant roots must be absolute (callers pass canonical paths).
    RelativeRoot(PathBuf),
    /// Root contains a character that cannot appear safely in an SBPL
    /// string literal (`"`, `\`, control chars incl. newline).
    UnsafeRoot(PathBuf),
    /// A writable profile with no writable roots is a caller bug:
    /// use [`profile_readonly`] instead. Fail-closed, never silent.
    EmptyWritableRoots,
}

impl fmt::Display for SeatbeltError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::RelativeRoot(p) => write!(f, "writable root {} is not absolute", p.display()),
            Self::UnsafeRoot(p) => {
                write!(
                    f,
                    "writable root {} cannot appear in an SBPL profile",
                    p.display()
                )
            }
            Self::EmptyWritableRoots => {
                write!(
                    f,
                    "writable profile needs at least one root (use read-only)"
                )
            }
        }
    }
}

impl std::error::Error for SeatbeltError {}

/// Validate one grant root for SBPL interpolation. Roots are embedded
/// in double-quoted SBPL strings, so `"`/`\`/control characters are
/// rejected outright (fail-closed) rather than escaped — a root that
/// needs escaping is never a canonical path a caller should grant.
fn validate_root(root: &Path) -> Result<(), SeatbeltError> {
    if !root.is_absolute() {
        return Err(SeatbeltError::RelativeRoot(root.to_path_buf()));
    }
    let text = root.to_string_lossy();
    if text
        .chars()
        .any(|c| c == '"' || c == '\\' || c.is_control())
    {
        return Err(SeatbeltError::UnsafeRoot(root.to_path_buf()));
    }
    Ok(())
}

/// Sort + dedupe validated roots so profile text is deterministic.
fn normalized_roots(roots: &[PathBuf]) -> Result<Vec<PathBuf>, SeatbeltError> {
    for root in roots {
        validate_root(root)?;
    }
    let mut sorted: Vec<PathBuf> = roots.to_vec();
    sorted.sort();
    sorted.dedup();
    Ok(sorted)
}

fn allow_write_line(root: &Path) -> String {
    format!("(allow file-write* (subpath \"{}\"))", root.display())
}

/// Shared profile skeleton: deny by default, reads/exec allowed,
/// writes denied except under the listed roots. `scratch` (canonical
/// temp dir supplied by the caller) is always writable by the program.
fn build_profile(writable_roots: &[PathBuf], scratch: &Path) -> String {
    let mut lines = vec![
        "(version 1)".to_owned(),
        "(deny default)".to_owned(),
        "(allow file-read*)".to_owned(),
        "(allow process-exec)".to_owned(),
        "(deny file-write*)".to_owned(),
    ];
    for root in writable_roots {
        lines.push(allow_write_line(root));
    }
    lines.push(allow_write_line(scratch));
    lines.join("\n") + "\n"
}

/// Read-only profile (RP-I5): deny-write everywhere except `scratch`
/// under the canonical temp dir.
pub fn profile_readonly(scratch: &Path) -> Result<String, SeatbeltError> {
    validate_root(scratch)?;
    Ok(build_profile(&[], scratch))
}

/// Writable profile (RP-I5): allow-write under each canonical writable
/// root plus `scratch`; everything else stays deny-write. Roots are
/// sorted/deduped for deterministic output.
pub fn profile_writable(
    writable_roots: &[PathBuf],
    scratch: &Path,
) -> Result<String, SeatbeltError> {
    validate_root(scratch)?;
    if writable_roots.is_empty() {
        return Err(SeatbeltError::EmptyWritableRoots);
    }
    let roots = normalized_roots(writable_roots)?;
    Ok(build_profile(&roots, scratch))
}

/// Argv plan for running `program` under `profile` via Seatbelt:
/// `[sandbox-exec, -p, <profile>, --, <program>, args…]`. Argv array
/// only — program arguments (including profile-shaped text) are data
/// elements, never interpolated into the profile string.
pub fn plan_argv(profile: &str, program: &Path, args: &[String]) -> Vec<String> {
    let mut argv = vec![
        SANDBOX_EXEC.to_owned(),
        "-p".to_owned(),
        profile.to_owned(),
        "--".to_owned(),
        program.to_string_lossy().into_owned(),
    ];
    argv.extend(args.iter().cloned());
    argv
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch() -> PathBuf {
        PathBuf::from("/private/tmp/redchats-scratch")
    }

    #[test]
    fn readonly_profile_denies_writes_except_scratch() {
        let profile = profile_readonly(&scratch()).unwrap();
        assert!(profile.starts_with("(version 1)\n(deny default)"));
        assert!(profile.contains("(deny file-write*)"));
        assert!(profile.contains("(subpath \"/private/tmp/redchats-scratch\")"));
        assert_eq!(
            profile.matches("allow file-write*").count(),
            1,
            "only the scratch allow-write line: {profile}"
        );
    }

    #[test]
    fn writable_profile_grants_sorted_roots_plus_scratch() {
        let roots = vec![
            PathBuf::from("/private/tmp/ws-b"),
            PathBuf::from("/private/tmp/ws-a"),
            PathBuf::from("/private/tmp/ws-a"),
        ];
        let profile = profile_writable(&roots, &scratch()).unwrap();
        let a = profile.find("ws-a").unwrap();
        let b = profile.find("ws-b").unwrap();
        let s = profile.find("redchats-scratch").unwrap();
        assert!(
            a < b && b < s,
            "roots sorted/deduped, scratch last: {profile}"
        );
        assert_eq!(profile.matches("ws-a").count(), 1, "duplicates deduped");
        // Deterministic: same input order shuffled, same text.
        let shuffled = profile_writable(
            &[
                PathBuf::from("/private/tmp/ws-a"),
                PathBuf::from("/private/tmp/ws-b"),
            ],
            &scratch(),
        )
        .unwrap();
        assert_eq!(profile, shuffled);
    }

    #[test]
    fn relative_unsafe_and_empty_roots_fail_closed() {
        assert!(matches!(
            profile_readonly(Path::new("relative/scratch")),
            Err(SeatbeltError::RelativeRoot(_))
        ));
        assert!(matches!(
            profile_readonly(Path::new("/tmp/evil\"root")),
            Err(SeatbeltError::UnsafeRoot(_))
        ));
        assert!(matches!(
            profile_readonly(Path::new("/tmp/evil\nroot")),
            Err(SeatbeltError::UnsafeRoot(_))
        ));
        assert!(matches!(
            profile_writable(&[], &scratch()),
            Err(SeatbeltError::EmptyWritableRoots)
        ));
        assert!(matches!(
            profile_writable(&[PathBuf::from("ws")], &scratch()),
            Err(SeatbeltError::RelativeRoot(_))
        ));
    }

    #[test]
    fn argv_plan_keeps_user_data_as_data_never_profile_text() {
        let profile = profile_readonly(&scratch()).unwrap();
        let evil = "(allow file-write* (subpath \"/\"))".to_owned();
        let argv = plan_argv(
            &profile,
            Path::new("/usr/bin/cargo"),
            std::slice::from_ref(&evil),
        );
        assert_eq!(argv[0], SANDBOX_EXEC);
        assert_eq!(argv[1], "-p");
        assert_eq!(argv[2], profile);
        assert_eq!(argv[3], "--");
        assert_eq!(argv[4], "/usr/bin/cargo");
        assert_eq!(argv[5], evil);
        assert_eq!(argv.len(), 6);
        // The profile string gained no write grant from the user arg.
        assert_eq!(profile.matches("allow file-write*").count(), 1);
    }
}
