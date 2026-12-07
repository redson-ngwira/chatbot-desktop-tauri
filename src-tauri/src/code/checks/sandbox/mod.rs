//! Sandbox runner: Linux bwrap probe + argv baseline, Seatbelt argv
//! behind a functional probe, fail-closed refusal (RP-I1/I2/I4/I5).
//! Consumes `programs` (`PlannedCommand`, G-13 bootstrap), `output`
//! (`OutputCapture`), `denial` (`classify`/`check_refusal`), `snapshot`
//! (RP-J3 labelling; writable root is a caller snapshot copy), and
//! `seatbelt` (`plan_argv` behind a probe). Argv rule (G-13): roots,
//! programs, user args are argv *elements* — never interpolation into
//! a shell string; the only shell string is fixed `exec "$@"`.
//! Windows: `unavailable` by policy (RP-I7/B-WIN).

mod error;
mod plan;
mod probe;
mod run;
mod stream;

pub use error::SandboxError;
pub use plan::{Invocation, TMPFS_BYTES, plan_bwrap, plan_seatbelt_argv};
pub use probe::{PROBE_TIMEOUT, ProbeOutcome, fixed_path, probe_argv, probe_bwrap, probe_seatbelt};
pub use run::{DEFAULT_TIMEOUT, SandboxRunner};
pub use stream::{CheckOutputSink, NullSink, OutputChunk, PROGRESS_CAP, RunOutcome, Stream};

#[cfg(test)]
mod tests {
    use super::super::EnforcementLevel;
    use super::super::output::OutputClass;
    use super::super::programs::PlannedCommand;
    use super::super::{Backend, OsClass, denial, enforcement_for, programs, seatbelt};
    use super::*;
    use std::path::{Path, PathBuf};
    use std::time::Duration;
    fn planned() -> PlannedCommand {
        PlannedCommand {
            program: PathBuf::from("/usr/bin/cargo"),
            args: vec!["test".into(), "$(rm -rf ~)".into()],
        }
    }
    fn invocation() -> Invocation {
        Invocation::readonly("/home/user/project", "/tmp")
    }
    #[test]
    fn readonly_plan_has_baseline_flags_and_no_shell() {
        let argv = plan_bwrap(Path::new("/usr/bin/bwrap"), &invocation(), &planned()).unwrap();
        for flag in [
            "--unshare-all",
            "--unshare-net",
            "--cap-drop",
            "--clearenv",
            "--die-with-parent",
        ] {
            assert!(argv.contains(&flag.to_owned()), "missing {flag}");
        }
        assert!(argv.windows(2).any(|w| w == ["--ro-bind", "/usr"]));
        assert!(!argv.iter().any(|a| a == programs::SH_BOOTSTRAP));
        assert_eq!(argv.last().unwrap(), "$(rm -rf ~)");
        assert!(argv.contains(&TMPFS_BYTES.to_string()));
    }
    #[test]
    fn writable_plan_binds_root_and_keeps_user_data_positional() {
        let inv = Invocation::writable("/tmp/snapshot-root", "/tmp");
        let argv = plan_bwrap(Path::new("/usr/bin/bwrap"), &inv, &planned()).unwrap();
        assert!(
            argv.windows(2)
                .any(|w| w == ["--bind", "/tmp/snapshot-root"])
        );
        let boot = argv
            .iter()
            .position(|a| a == programs::SH_BOOTSTRAP)
            .expect("bootstrap present");
        assert!(!programs::SH_BOOTSTRAP.contains("/tmp/snapshot-root"));
        assert_eq!(argv[boot + 1], "sh");
        assert_eq!(argv[boot + 2], "/usr/bin/cargo");
        assert!(argv.contains(&"$(rm -rf ~)".to_owned()));
    }
    #[test]
    fn relative_roots_and_nul_args_refused() {
        let rel = Invocation::readonly("relative/root", "/tmp");
        assert!(matches!(
            plan_bwrap(Path::new("/usr/bin/bwrap"), &rel, &planned()),
            Err(SandboxError::RelativeRoot(_))
        ));
        let bad = PlannedCommand {
            program: PathBuf::from("/usr/bin/true"),
            args: vec!["a\0b".into()],
        };
        assert!(plan_bwrap(Path::new("/usr/bin/bwrap"), &invocation(), &bad).is_err());
        assert_eq!(
            probe_argv(Path::new("/usr/bin/bwrap")),
            ["/usr/bin/bwrap", "--", "/usr/bin/true"]
        );
    }
    #[test]
    fn fail_closed_without_runner_carries_runner_never_ran_verdict() {
        for os in [OsClass::Linux, OsClass::Macos, OsClass::Windows] {
            let report = enforcement_for(os, false);
            let runner = SandboxRunner::with_enforcement(report.clone(), None);
            let mut sink = NullSink;
            match runner.run(&invocation(), &planned(), DEFAULT_TIMEOUT, None, &mut sink) {
                Err(SandboxError::Unavailable { verdict, .. }) => {
                    assert_eq!(verdict.class, denial::DenialClass::RunnerNeverRan, "{os:?}");
                    assert_eq!(verdict.backend, report.backend);
                }
                other => panic!("expected Unavailable, got {other:?}"),
            }
        }
    }
    #[test]
    fn seatbelt_plan_requires_probe_and_never_grants_from_user_args() {
        let inv = Invocation::writable("/private/tmp/ws", "/private/tmp");
        let cmd = PlannedCommand {
            program: PathBuf::from("/usr/bin/cargo"),
            args: vec!["(allow file-write* (subpath \"/\"))".into()],
        };
        match plan_seatbelt_argv(&inv, &cmd, false) {
            Err(SandboxError::Unavailable { verdict, .. }) => {
                assert_eq!(verdict.class, denial::DenialClass::RunnerNeverRan);
                assert_eq!(verdict.backend, Backend::Seatbelt);
            }
            other => panic!("expected Unavailable, got {other:?}"),
        }
        let argv = plan_seatbelt_argv(&inv, &cmd, true).unwrap();
        assert_eq!(argv[0], seatbelt::SANDBOX_EXEC);
        assert!(argv[2].contains("(deny file-write*)"));
        assert_eq!(argv.last().unwrap(), &cmd.args[0]);
    }
    #[test]
    fn detect_and_live_true_run_are_honest() {
        let runner = SandboxRunner::detect();
        match runner.enforcement().level {
            EnforcementLevel::Full => assert!(runner.bwrap.is_some() && runner.refusal().is_none()),
            _ => assert!(runner.refusal().is_some()),
        }
        #[cfg(target_os = "linux")]
        {
            let mut sink = NullSink;
            let cmd = PlannedCommand {
                program: PathBuf::from("/usr/bin/true"),
                args: vec![],
            };
            let inv = Invocation::readonly(std::env::temp_dir(), "/tmp");
            match runner.run(&inv, &cmd, Duration::from_secs(10), None, &mut sink) {
                Ok(outcome) => assert_eq!(outcome.class, OutputClass::Passed),
                Err(SandboxError::Unavailable { .. }) => assert!(runner.refusal().is_some()),
                Err(other) => panic!("unexpected error shape: {other:?}"),
            }
        }
    }
}
