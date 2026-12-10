//! Subprocess environment hardening: pure scrubbing helpers plus a
//! [`std::process::Command`] builder that starts from a clean slate.
//!
//! Two complementary operations:
//!
//! - [`scrub_env`] / [`scrub_env_except`] filter an explicit
//!   `(key, value)` list, dropping keys that look secret-bearing
//!   ([`is_sensitive_key`]) unless the caller keeps them by name.
//! - [`hardened_command`] builds a command with `env_clear()` and
//!   then passes through only `PATH`, `HOME`, and `LANG` from the
//!   parent environment (see [`hardening_env`], the pure function it
//!   is built on). Everything else the parent has — provider keys,
//!   cloud credentials, tokens — is absent from the child.
//!
//! stdin/stdout/stderr are left at the `Command` defaults (inherit).

use std::path::Path;
use std::process::Command;

/// Environment variable names a hardened child may inherit from the
/// parent: executable lookup needs `PATH`, home-relative config
/// usually needs `HOME`, and `LANG` keeps locale/encoding sane.
/// Nothing else is passed through.
pub const PASSTHROUGH_KEYS: [&str; 3] = ["PATH", "HOME", "LANG"];

/// Substrings (already uppercase) that mark a key as secret-bearing.
const SENSITIVE_MARKERS: [&str; 4] = ["KEY", "TOKEN", "SECRET", "PASSWORD"];

/// Whether `key` looks like it carries a secret.
///
/// Crude substring test, case-insensitive: the uppercased key is
/// checked for `KEY`, `TOKEN`, `SECRET`, or `PASSWORD`. This has
/// false positives by design trade-off — e.g. `MONKEY` contains
/// `KEY` and is treated as sensitive. Erring towards scrubbing is
/// the point; callers with a legitimate innocuous key can keep it
/// explicitly via [`scrub_env_except`].
pub fn is_sensitive_key(key: &str) -> bool {
    let upper = key.to_ascii_uppercase();
    SENSITIVE_MARKERS
        .iter()
        .any(|marker| upper.contains(marker))
}

/// Remove secret-looking entries from `envs`, preserving the order
/// of the survivors. Equivalent to [`scrub_env_except`] with an
/// empty keep-list.
pub fn scrub_env(envs: Vec<(String, String)>) -> Vec<(String, String)> {
    scrub_env_except(envs, &[])
}

/// Like [`scrub_env`], but entries whose key matches an entry of
/// `keep` (exact match, case-insensitive) are retained even when
/// [`is_sensitive_key`] would otherwise scrub them.
pub fn scrub_env_except(envs: Vec<(String, String)>, keep: &[&str]) -> Vec<(String, String)> {
    envs.into_iter()
        .filter(|(key, _)| {
            !is_sensitive_key(key) || keep.iter().any(|k| k.eq_ignore_ascii_case(key))
        })
        .collect()
}

/// The pure core of [`hardened_command`]: from the parent `input`
/// environment, keep only [`PASSTHROUGH_KEYS`] (`PATH`, `HOME`,
/// `LANG`, matched exactly), preserving order. Factoring this out
/// makes the policy unit-testable without mutating the process-wide
/// environment in tests (which would race across parallel tests).
pub fn hardening_env(input: &[(String, String)]) -> Vec<(String, String)> {
    input
        .iter()
        .filter(|(key, _)| PASSTHROUGH_KEYS.contains(&key.as_str()))
        .cloned()
        .collect()
}

/// Build a hardened `Command` for `program` with `args`.
///
/// The command starts with `env_clear()` (no parent variables at
/// all), then only `PATH`/`HOME`/`LANG` are re-added from the
/// current process environment via [`hardening_env`]. If `cwd` is
/// `Some`, it becomes the child's working directory; `None`
/// inherits the parent's directory (the `Command` default).
/// stdin/stdout/stderr keep their defaults (inherit). Parent
/// values are read with `vars_os` and converted lossily to
/// `String`, so a non-UTF-8 `PATH`/`HOME`/`LANG` would be mangled
/// rather than passed through byte-exactly.
pub fn hardened_command(program: &str, args: &[&str], cwd: Option<&Path>) -> Command {
    let parent_env: Vec<(String, String)> = std::env::vars_os()
        .map(|(key, value)| {
            (
                key.to_string_lossy().into_owned(),
                value.to_string_lossy().into_owned(),
            )
        })
        .collect();
    let mut command = Command::new(program);
    command.env_clear();
    for (key, value) in hardening_env(&parent_env) {
        command.env(key, value);
    }
    command.args(args);
    if let Some(cwd) = cwd {
        command.current_dir(cwd);
    }
    command
}

/// Convenience: [`hardened_command`] with a mandatory working directory.
pub fn hardened_command_in(program: &str, args: &[&str], cwd: &Path) -> Command {
    hardened_command(program, args, Some(cwd))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn env(pairs: &[(&str, &str)]) -> Vec<(String, String)> {
        pairs
            .iter()
            .map(|(k, v)| ((*k).into(), (*v).into()))
            .collect()
    }

    #[test]
    fn sensitive_key_matches_all_markers_case_insensitively() {
        for key in [
            "AWS_SECRET_ACCESS_KEY",
            "api_key",
            "OPENAI_API_KEY",
            "AUTH_TOKEN",
            "my-token",
            "client_secret",
            "PASSWORD",
            "dbPassword",
            "KEY",
        ] {
            assert!(is_sensitive_key(key), "{key} should be sensitive");
        }
    }

    #[test]
    fn sensitive_key_rejects_innocuous_keys() {
        for key in ["PATH", "HOME", "LANG", "USER", "EDITOR", "TERM", "RUST_LOG"] {
            assert!(!is_sensitive_key(key), "{key} should not be sensitive");
        }
    }

    #[test]
    fn sensitive_key_documented_false_positive() {
        // Crude substring rule: MONKEY contains KEY. Documented in
        // is_sensitive_key; scrub_env_except is the escape hatch.
        assert!(is_sensitive_key("MONKEY"));
    }

    #[test]
    fn scrub_env_removes_secrets_and_preserves_order() {
        let input = env(&[
            ("PATH", "/usr/bin"),
            ("AWS_SECRET_ACCESS_KEY", "s3cr3t"),
            ("EDITOR", "vi"),
            ("OPENAI_API_KEY", "sk-x"),
            ("LANG", "en_US.UTF-8"),
        ]);
        assert_eq!(
            scrub_env(input),
            env(&[
                ("PATH", "/usr/bin"),
                ("EDITOR", "vi"),
                ("LANG", "en_US.UTF-8"),
            ])
        );
    }

    #[test]
    fn scrub_env_except_keeps_named_keys() {
        let input = env(&[
            ("MONKEY", "business"),
            ("MY_TOKEN", "kept-anyway"),
            ("OTHER_SECRET", "dropped"),
        ]);
        assert_eq!(
            scrub_env_except(input, &["monkey", "MY_TOKEN"]),
            env(&[("MONKEY", "business"), ("MY_TOKEN", "kept-anyway")])
        );
    }

    #[test]
    fn hardening_env_passes_only_path_home_lang() {
        let input = env(&[
            ("PATH", "/usr/bin"),
            ("AWS_SECRET_ACCESS_KEY", "s3cr3t"),
            ("HOME", "/home/u"),
            ("OPENAI_API_KEY", "sk-x"),
            ("LANG", "C.UTF-8"),
            ("EDITOR", "vi"),
            ("LD_PRELOAD", "/tmp/evil.so"),
        ]);
        assert_eq!(
            hardening_env(&input),
            env(&[
                ("PATH", "/usr/bin"),
                ("HOME", "/home/u"),
                ("LANG", "C.UTF-8"),
            ])
        );
    }

    #[test]
    fn hardening_env_empty_input_is_empty() {
        assert!(hardening_env(&[]).is_empty());
    }

    #[test]
    fn hardened_command_builds_without_running() {
        // Building (not spawning) proves the constructor wires
        // env_clear + passthrough; Command::get_envs exposes them.
        let cmd = hardened_command("true", &["--ignored"], None);
        assert_eq!(cmd.get_program(), "true");
        let envs: Vec<(String, Option<std::ffi::OsString>)> = cmd
            .get_envs()
            .map(|(k, v)| (k.to_string_lossy().into_owned(), v.map(ToOwned::to_owned)))
            .collect();
        // env_clear() is represented by a removal entry; every
        // concrete assignment present must be a passthrough key.
        for (key, value) in &envs {
            if value.is_some() {
                assert!(
                    PASSTHROUGH_KEYS.contains(&key.as_str()),
                    "unexpected env {key} in hardened command"
                );
            }
        }
        let in_cwd = hardened_command_in("true", &[], Path::new("."));
        assert_eq!(in_cwd.get_current_dir(), Some(Path::new(".")));
    }
}
