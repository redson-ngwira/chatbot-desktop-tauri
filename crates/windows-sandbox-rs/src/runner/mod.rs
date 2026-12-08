//! Pure Windows sandbox planning: [`JobLimits`], [`WindowsPlan`] and
//! [`build_plan`].
//!
//! Planning is a pure function: same inputs, same plan, no filesystem,
//! environment or process access, and no Windows API calls of any kind.
//! A built plan records what a future Job Object runner *would* enforce;
//! it is never evidence that anything ran confined. Execution lives in
//! [`crate::service`], which currently refuses to run at all
//! (fail-closed) until Job Object confinement is implemented.
//!
//! [`WinError`] is defined here, with the plan layer, so that
//! `build_plan` and `run_windows` share one error type; `crate::service`
//! re-exports it.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Resource limits a future Windows Job Object runner would apply.
///
/// These are plan data only today: nothing enforces them yet (see the
/// crate docs). `max_processes` and `active_process_limit` are kept as
/// separate fields because a Job Object exposes them separately
/// (overall process count vs. active-process cap); both default to 64
/// and a future runner must document how it maps each field.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct JobLimits {
    /// Per-job/commit memory cap in bytes. Default `1 << 29` (512 MiB).
    pub max_memory_bytes: u64,
    /// Maximum number of processes in the job. Default 64.
    pub max_processes: u32,
    /// Job Object active-process limit. Default 64.
    pub active_process_limit: u32,
    /// Whether processes may break away from the job. Default `false`
    /// (fail-closed: a sandboxed child must not escape the job).
    pub breakaway_ok: bool,
}

impl Default for JobLimits {
    fn default() -> Self {
        Self {
            max_memory_bytes: 1 << 29,
            max_processes: 64,
            active_process_limit: 64,
            breakaway_ok: false,
        }
    }
}

/// Why planning or (in the future) running a Windows plan did not
/// happen. Both variants mean *nothing was executed*.
#[derive(Debug, Error)]
pub enum WinError {
    /// `build_plan` was given no command words at all.
    #[error("command words must not be empty")]
    EmptyCommand,

    /// Execution is not implemented: Windows Job Object confinement has
    /// not landed, so `run_windows` fails closed on every OS (including
    /// Windows) rather than spawning anything unsandboxed.
    #[error("windows sandbox unsupported on {os}: {reason}")]
    UnsupportedPlatform {
        os: &'static str,
        reason: &'static str,
    },

    /// A confined run was attempted (Windows only) but a Win32 step
    /// failed; nothing is guaranteed to have executed. The child, if
    /// spawned, is terminated via job-close before this surfaces.
    #[error("windows sandbox run failed: {detail}")]
    RunFailed { detail: String },
}

/// A fully-resolved Windows sandbox plan: the command to run under a
/// future Job Object, the limits it would be confined to, and an
/// optional working directory. Pure data; building one runs nothing.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WindowsPlan {
    pub command: Vec<String>,
    pub limits: JobLimits,
    pub cwd: Option<PathBuf>,
}

/// Effective Job Object active-process limit: the tighter of
/// `max_processes` and `active_process_limit`, with `0` meaning
/// "no limit" for that field (so a lone zero defers to the other,
/// and both zero stays unlimited, matching Job Object semantics).
pub fn effective_active_process_limit(limits: &JobLimits) -> u32 {
    match (limits.max_processes, limits.active_process_limit) {
        (0, other) | (other, 0) => other,
        (a, b) => a.min(b),
    }
}

/// Quote `words` into a single Windows command line
/// (`CommandLineToArgvW`-round-trippable): args containing
/// whitespace, a quote, or nothing at all are wrapped in quotes
/// with backslashes escaped per the standard rules.
pub fn quote_command_line(words: &[String]) -> String {
    let mut out = String::new();
    for (i, word) in words.iter().enumerate() {
        if i > 0 {
            out.push(' ');
        }
        let needs_quotes =
            word.is_empty() || word.chars().any(|c| c == ' ' || c == '\t' || c == '"');
        if !needs_quotes {
            out.push_str(word);
            continue;
        }
        out.push('"');
        let mut backslashes = 0usize;
        for c in word.chars() {
            match c {
                '\\' => backslashes += 1,
                '"' => {
                    for _ in 0..backslashes * 2 {
                        out.push('\\');
                    }
                    backslashes = 0;
                    out.push('\\');
                    out.push('"');
                }
                _ => {
                    for _ in 0..backslashes {
                        out.push('\\');
                    }
                    backslashes = 0;
                    out.push(c);
                }
            }
        }
        for _ in 0..backslashes * 2 {
            out.push('\\');
        }
        out.push('"');
    }
    out
}

/// Build the Windows plan for `command_words` in `cwd` under `limits`.
///
/// Pure: copies the inputs into a [`WindowsPlan`], no I/O. Returns
/// [`WinError::EmptyCommand`] when `command_words` is empty — there is
/// no command to confine, so there is no plan.
pub fn build_plan(
    command_words: &[String],
    cwd: Option<&Path>,
    limits: &JobLimits,
) -> Result<WindowsPlan, WinError> {
    if command_words.is_empty() {
        return Err(WinError::EmptyCommand);
    }
    Ok(WindowsPlan {
        command: command_words.to_vec(),
        limits: *limits,
        cwd: cwd.map(Path::to_path_buf),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn job_limits_defaults_are_documented_values() {
        let limits = JobLimits::default();
        assert_eq!(limits.max_memory_bytes, 1 << 29);
        assert_eq!(limits.max_memory_bytes, 536_870_912);
        assert_eq!(limits.max_processes, 64);
        assert_eq!(limits.active_process_limit, 64);
        assert!(!limits.breakaway_ok);
    }

    #[test]
    fn build_plan_copies_command_cwd_and_limits() {
        let limits = JobLimits {
            max_memory_bytes: 1 << 20,
            max_processes: 4,
            active_process_limit: 2,
            breakaway_ok: true,
        };
        let plan = build_plan(
            &["echo".to_owned(), "hello".to_owned()],
            Some(Path::new("/tmp/work")),
            &limits,
        )
        .expect("non-empty command must plan");
        assert_eq!(plan.command, ["echo", "hello"]);
        assert_eq!(plan.cwd, Some(PathBuf::from("/tmp/work")));
        assert_eq!(plan.limits, limits);
    }

    #[test]
    fn build_plan_without_cwd_keeps_none() {
        let plan = build_plan(&["echo".to_owned()], None, &JobLimits::default())
            .expect("non-empty command must plan");
        assert_eq!(plan.cwd, None);
    }

    #[test]
    fn build_plan_rejects_empty_command_words() {
        match build_plan(&[], None, &JobLimits::default()) {
            Err(WinError::EmptyCommand) => {}
            other => panic!("expected EmptyCommand, got {other:?}"),
        }
    }

    #[test]
    fn effective_limit_takes_tighter_cap_with_zero_as_unlimited() {
        let lim = |a: u32, b: u32| JobLimits {
            max_processes: a,
            active_process_limit: b,
            ..JobLimits::default()
        };
        assert_eq!(effective_active_process_limit(&lim(64, 64)), 64);
        assert_eq!(effective_active_process_limit(&lim(4, 64)), 4);
        assert_eq!(effective_active_process_limit(&lim(0, 8)), 8);
        assert_eq!(effective_active_process_limit(&lim(8, 0)), 8);
        assert_eq!(effective_active_process_limit(&lim(0, 0)), 0);
    }

    #[test]
    fn quote_command_line_handles_spaces_quotes_and_backslashes() {
        assert_eq!(
            quote_command_line(&["echo".into(), "hello".into()]),
            "echo hello"
        );
        assert_eq!(
            quote_command_line(&["echo".into(), "two words".into()]),
            "echo \"two words\""
        );
        assert_eq!(quote_command_line(&["".into()]), "\"\"");
        assert_eq!(
            quote_command_line(&["echo".into(), "say \"hi\"".into()]),
            "echo \"say \\\"hi\\\"\""
        );
        assert_eq!(
            quote_command_line(&["echo".into(), "trail\\".into()]),
            "echo trail\\"
        );
        assert_eq!(
            quote_command_line(&["echo".into(), "a\\b c\\".into()]),
            "echo \"a\\b c\\\\\""
        );
    }

    #[test]
    fn plan_round_trips_through_json() {
        let plan = build_plan(
            &["echo".to_owned(), "hello".to_owned()],
            Some(Path::new("/tmp/work")),
            &JobLimits::default(),
        )
        .expect("non-empty command must plan");
        let json = serde_json::to_string(&plan).unwrap();
        let back: WindowsPlan = serde_json::from_str(&json).unwrap();
        assert_eq!(back, plan);
    }
}
