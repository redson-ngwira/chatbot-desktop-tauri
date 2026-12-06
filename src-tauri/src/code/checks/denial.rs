//! Denial classification + fail-closed refusal reasons (RP-I3/I4).
//!
//! Heuristic by necessity (per-backend stderr signatures; exit codes
//! alone cannot distinguish confinement from program failure): the
//! signatures below are labelled heuristics, precedence is normative —
//! *runner-never-ran* is always classified before *confinement-denied*,
//! so a spawn failure can never be misreported to the model as a
//! sandbox denial (or vice versa). Snippets are bounded.

use super::{Backend, EnforcementLevel, EnforcementReport, output::preview};

/// Per-stream snippet cap in verdicts.
pub const MAX_SNIPPET_BYTES: usize = 512;

/// One failed run as reported by a runner (spawn outcome + streams).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunFailure {
    pub backend: Backend,
    /// False when the runner process never started (spawn/probe error).
    pub runner_started: bool,
    pub exit_code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
}

/// Classification of a failed run.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DenialClass {
    /// The runner never executed the program (spawn failure, missing
    /// runner, or the Windows exit-127 contract).
    RunnerNeverRan,
    /// The program ran but confinement refused its write/access.
    ConfinementDenied,
    /// The program ran and failed on its own terms.
    ProgramFailed,
    /// No signature matched; stated honestly as unknown.
    Unknown,
}

/// Verdict with a bounded stderr snippet (stdout when stderr is empty).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DenialVerdict {
    pub class: DenialClass,
    pub backend: Backend,
    pub snippet: String,
    pub snippet_truncated: bool,
}

/// Case-insensitive containment without allocating a lowered copy.
fn contains_ci(haystack: &str, needle: &str) -> bool {
    if needle.len() > haystack.len() {
        return false;
    }
    haystack
        .as_bytes()
        .windows(needle.len())
        .any(|w| w.eq_ignore_ascii_case(needle.as_bytes()))
}

/// Per-backend confinement-denial signatures (RP-I3):
/// bwrap read-only fs, Seatbelt `operation not permitted`, Windows
/// `Access is denied`. Heuristics — matched text is quoted in the
/// verdict snippet so the model/tool layer sees the evidence.
fn has_denial_signature(backend: Backend, stderr: &str) -> bool {
    match backend {
        Backend::Bwrap => contains_ci(stderr, "read-only file system"),
        Backend::Seatbelt => contains_ci(stderr, "operation not permitted"),
        Backend::WindowsAcl => contains_ci(stderr, "access is denied"),
        Backend::None => false,
    }
}

/// Windows restricted-token contract (RP-I7, if ever built): exit 127
/// or a `windows-acl-run:` stderr prefix means the runner itself
/// refused/failed before the program ran. Backend-gated: exit 127 from
/// an ordinary program on other backends is a program failure.
fn windows_runner_never_ran(failure: &RunFailure) -> bool {
    failure.backend == Backend::WindowsAcl
        && (failure.exit_code == Some(127)
            || failure.stderr.trim_start().starts_with("windows-acl-run:"))
}

/// Classify a failed run. Precedence (normative, RP-I3):
/// runner-never-ran > confinement-denied (signature) > program-failed.
pub fn classify(failure: &RunFailure) -> DenialVerdict {
    let class = if !failure.runner_started || windows_runner_never_ran(failure) {
        DenialClass::RunnerNeverRan
    } else if has_denial_signature(failure.backend, &failure.stderr) {
        DenialClass::ConfinementDenied
    } else if failure.exit_code.is_some_and(|code| code != 0) {
        DenialClass::ProgramFailed
    } else {
        DenialClass::Unknown
    };
    let source = if failure.stderr.is_empty() {
        &failure.stdout
    } else {
        &failure.stderr
    };
    DenialVerdict {
        class,
        backend: failure.backend,
        snippet_truncated: source.len() > MAX_SNIPPET_BYTES,
        snippet: preview(source, MAX_SNIPPET_BYTES),
    }
}

/// Fail-closed refusal (RP-I4): `Some(reason)` refuses all checks
/// unless enforcement is `full`. An empty reason on a non-full report
/// is replaced so the refusal always names a cause.
pub fn check_refusal(report: &EnforcementReport) -> Option<String> {
    if report.level == EnforcementLevel::Full {
        return None;
    }
    if report.reason.is_empty() {
        Some(format!(
            "check enforcement unavailable (backend {}); no checks run",
            report.backend.name()
        ))
    } else {
        Some(report.reason.clone())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn failure(backend: Backend, started: bool, exit: Option<i32>, stderr: &str) -> RunFailure {
        RunFailure {
            backend,
            runner_started: started,
            exit_code: exit,
            stdout: String::new(),
            stderr: stderr.to_owned(),
        }
    }

    #[test]
    fn runner_never_ran_beats_denial_signature() {
        // Spawn failure whose stderr also contains a signature must
        // still classify as runner-never-ran (RP-I3 precedence).
        let got = classify(&failure(
            Backend::Bwrap,
            false,
            None,
            "bwrap: read-only file system while setting up",
        ));
        assert_eq!(got.class, DenialClass::RunnerNeverRan);
        assert_eq!(got.backend, Backend::Bwrap);
    }

    #[test]
    fn per_backend_signatures_classify_confinement_denied() {
        let cases = [
            (
                Backend::Bwrap,
                "cp: cannot create file: Read-Only File System",
            ),
            (
                Backend::Seatbelt,
                "sandbox-exec: cp: Operation not permitted",
            ),
            (Backend::WindowsAcl, "Access is denied."),
        ];
        for (backend, stderr) in cases {
            let got = classify(&failure(backend, true, Some(1), stderr));
            assert_eq!(got.class, DenialClass::ConfinementDenied, "{backend:?}");
        }
    }

    #[test]
    fn windows_exit_127_contract_is_runner_never_ran_only_on_windows_acl() {
        let win = classify(&failure(Backend::WindowsAcl, true, Some(127), ""));
        assert_eq!(win.class, DenialClass::RunnerNeverRan);
        let prefixed = classify(&failure(
            Backend::WindowsAcl,
            true,
            Some(1),
            "windows-acl-run: token create failed",
        ));
        assert_eq!(prefixed.class, DenialClass::RunnerNeverRan);
        // Same exit on Linux is an ordinary program failure.
        let linux = classify(&failure(Backend::Bwrap, true, Some(127), "cmd not found"));
        assert_eq!(linux.class, DenialClass::ProgramFailed);
    }

    #[test]
    fn plain_nonzero_exit_without_signature_is_program_failed() {
        let got = classify(&failure(
            Backend::Bwrap,
            true,
            Some(101),
            "error[E0308]: mismatched types",
        ));
        assert_eq!(got.class, DenialClass::ProgramFailed);
        assert!(got.snippet.contains("E0308"));
        assert!(!got.snippet_truncated);
    }

    #[test]
    fn snippet_is_bounded_and_stdout_fallback_works() {
        let long = "x".repeat(MAX_SNIPPET_BYTES + 50);
        let got = classify(&failure(Backend::Bwrap, true, Some(1), &long));
        assert_eq!(got.snippet.len(), MAX_SNIPPET_BYTES);
        assert!(got.snippet_truncated);
        let mut stdout_only = failure(Backend::Bwrap, true, Some(1), "");
        stdout_only.stdout = "from stdout".to_owned();
        let got = classify(&stdout_only);
        assert_eq!(got.snippet, "from stdout");
    }

    #[test]
    fn refusal_reasons_fail_closed_per_level() {
        let full = EnforcementReport {
            level: EnforcementLevel::Full,
            backend: Backend::Bwrap,
            reason: "probed".to_owned(),
        };
        assert!(check_refusal(&full).is_none());
        for level in [EnforcementLevel::Partial, EnforcementLevel::Unavailable] {
            let report = EnforcementReport {
                level,
                backend: Backend::None,
                reason: String::new(),
            };
            let reason = check_refusal(&report).expect("non-full must refuse");
            assert!(reason.contains("unavailable"), "{reason}");
        }
    }
}
