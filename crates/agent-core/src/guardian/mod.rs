//! guardian — approval decisions for shell commands.
//!
//! A [`Guardian`] is built from an [`AgentConfig`]: its `allowlist`
//! entries become prefix-allow rules in an execpolicy [`Policy`], and
//! a small built-in deny list covers obviously destructive commands.
//! [`Guardian::decide`] is a pure decision function (no execution):
//! it combines the policy verdict with
//! `redchats-shell-command`'s classification.
//!
//! Decision semantics, in order:
//!
//! 1. An unparseable or empty command is `Forbidden` (it cannot be
//!    run safely, so it is never merely "needs approval").
//! 2. A policy `Forbidden` verdict (built-in deny rules) is
//!    `Forbidden`, even if an allowlist prefix would also match —
//!    denies win.
//! 3. A mutating command that is not allowlisted is
//!    `NeedsApproval`, regardless of any other signal.
//! 4. A read-only command whose policy verdict is `Allow` (explicit
//!    allow rule, or the classifier-based heuristics fallback) is
//!    `Allow`.
//! 5. Everything else (unknown programs, prompts) is
//!    `NeedsApproval`.
//!
//! The heuristics fallback fed to [`Policy::check`] is
//! [`Guardian::classifier_decision`]: allowlisted prefixes and
//! read-only commands are `Allow`, everything else is `Prompt`.

pub mod snapshots;

use redchats_config::AgentConfig;
use redchats_execpolicy_rules::{Decision, Policy};
use redchats_shell_command::{CommandClass, classify, split_words};

/// Built-in deny prefixes: obviously destructive commands that must
/// never run unattended (nor on a mere prompt). Kept deliberately
/// small and literal — prefix rules match whole tokens, so
/// `rm -rf /` denies only the `rm -rf /` argv shape (a following
/// path such as `/tmp/x` is not this rule's target; such commands
/// still classify as mutating and require approval unless
/// allowlisted).
const BUILTIN_DENY_PREFIXES: &[&[&str]] = &[&["rm", "-rf", "/"], &["git", "reset", "--hard"]];

/// The guardian's verdict for one shell command.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GuardianDecision {
    /// The command may run without approval.
    Allow,
    /// The command needs approval before it may run.
    NeedsApproval,
    /// The command must not run.
    Forbidden,
}

/// Approval guardian built from an [`AgentConfig`].
///
/// `allowlist` holds the parsed command prefixes (one word list per
/// config entry); `policy` is the execpolicy policy derived from the
/// same config — allow rules for the allowlist plus the built-in
/// deny rules — ready to hand to the shell tool as its `policy`.
#[derive(Debug, Clone)]
pub struct Guardian {
    /// Parsed allowlist prefixes, one per non-empty config entry.
    pub allowlist: Vec<Vec<String>>,
    /// Execpolicy policy built from the config (see module docs).
    pub policy: Policy,
    exact_commands: Vec<Vec<String>>,
    auto_run_sandboxed: bool,
}

impl Guardian {
    /// Build a guardian from `config`: parse its allowlist entries
    /// into word prefixes and build the matching [`Policy`] via
    /// [`Guardian::policy_from_config`].
    pub fn from_config(config: &AgentConfig) -> Self {
        let allowlist = config
            .allowlist
            .iter()
            .filter_map(|entry| split_words(entry).ok())
            .filter(|words| !words.is_empty())
            .collect::<Vec<_>>();
        Self {
            policy: Self::policy_from_config(config),
            allowlist,
            exact_commands: Vec::new(),
            auto_run_sandboxed: false,
        }
    }

    pub fn with_session_permissions(mut self, commands: impl IntoIterator<Item = String>, auto_run_sandboxed: bool) -> Self {
        self.exact_commands = commands.into_iter().filter_map(|command| split_words(&command).ok())
            .filter(|words| !words.is_empty()).collect();
        self.auto_run_sandboxed = auto_run_sandboxed;
        self
    }

    fn session_allows(&self, words: &[String]) -> bool {
        self.auto_run_sandboxed || self.exact_commands.iter().any(|command| command == words)
    }

    /// Build the execpolicy [`Policy`] for `config`: a prefix-allow
    /// rule per allowlist entry, plus the built-in deny prefixes.
    /// Empty/unparseable allowlist entries are skipped.
    pub fn policy_from_config(config: &AgentConfig) -> Policy {
        let mut policy = Policy::empty();
        for entry in &config.allowlist {
            let Ok(words) = split_words(entry) else {
                continue;
            };
            if words.is_empty() {
                continue;
            }
            // add_prefix_rule only fails on an empty prefix, which
            // the check above excludes.
            let _ = policy.add_prefix_rule(&words, Decision::Allow);
        }
        for prefix in BUILTIN_DENY_PREFIXES {
            let words: Vec<String> = prefix.iter().map(|w| (*w).to_owned()).collect();
            let _ = policy.add_prefix_rule(&words, Decision::Forbidden);
        }
        policy
    }

    /// Whether `words` starts with any allowlisted prefix.
    pub fn is_allowlisted(&self, words: &[String]) -> bool {
        self.allowlist
            .iter()
            .any(|prefix| !prefix.is_empty() && words.starts_with(prefix))
    }

    /// Heuristics fallback for [`Policy::check`]: `Allow` for
    /// allowlisted prefixes and read-only commands, `Prompt` for
    /// everything else.
    pub fn classifier_decision(&self, words: &[String]) -> Decision {
        if self.session_allows(words) || self.is_allowlisted(words) {
            return Decision::Allow;
        }
        match classify(words) {
            CommandClass::ReadOnly { .. } => Decision::Allow,
            _ => Decision::Prompt,
        }
    }

    /// Pure decision for a command string — see the module docs for
    /// the exact semantics. Never executes anything.
    pub fn decide(&self, command: &str) -> GuardianDecision {
        let words = match split_words(command) {
            Ok(words) if !words.is_empty() => words,
            _ => return GuardianDecision::Forbidden,
        };
        let evaluation = self
            .policy
            .check(&words, &|w: &[String]| self.classifier_decision(w));
        match evaluation.decision {
            Decision::Forbidden => GuardianDecision::Forbidden,
            Decision::Allow => {
                // Safety net behind the fallback: a mutating command
                // that is not allowlisted needs approval even if
                // some rule shape above said otherwise.
                if matches!(classify(&words), CommandClass::Mutating { .. })
                    && !self.is_allowlisted(&words) && !self.session_allows(&words)
                {
                    GuardianDecision::NeedsApproval
                } else {
                    GuardianDecision::Allow
                }
            }
            Decision::Prompt | Decision::PromptUser => GuardianDecision::NeedsApproval,
        }
    }
}

/// Build the execpolicy [`Policy`] for `config` (allowlist allow
/// rules plus built-in denies). See [`Guardian::policy_from_config`].
pub fn policy_from_config(config: &AgentConfig) -> Policy {
    Guardian::policy_from_config(config)
}

/// Build a [`Guardian`] from `config`. See [`Guardian::from_config`].
pub fn from_config(config: &AgentConfig) -> Guardian {
    Guardian::from_config(config)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config_with_allowlist(entries: &[&str]) -> AgentConfig {
        AgentConfig {
            allowlist: entries.iter().map(|s| (*s).to_owned()).collect(),
            ..AgentConfig::default()
        }
    }

    #[test]
    fn allowlisted_echo_is_allowed() {
        let guardian = Guardian::from_config(&config_with_allowlist(&["echo"]));
        assert_eq!(guardian.decide("echo hello"), GuardianDecision::Allow);
        assert_eq!(
            guardian.classifier_decision(&split_words("echo hi").unwrap()),
            Decision::Allow
        );
    }

    #[test]
    fn mutating_not_allowlisted_needs_approval() {
        let guardian = Guardian::from_config(&config_with_allowlist(&["echo"]));
        assert_eq!(
            guardian.decide("touch marker.txt"),
            GuardianDecision::NeedsApproval
        );
        assert_eq!(
            guardian.decide("rm file.txt"),
            GuardianDecision::NeedsApproval
        );
    }

    #[test]
    fn mutating_allowlisted_is_allowed() {
        let guardian = Guardian::from_config(&config_with_allowlist(&["touch"]));
        assert_eq!(guardian.decide("touch marker.txt"), GuardianDecision::Allow);
    }

    #[test]
    fn builtin_destructive_prefixes_are_forbidden() {
        let guardian = Guardian::from_config(&AgentConfig::default());
        assert_eq!(guardian.decide("rm -rf /"), GuardianDecision::Forbidden);
        assert_eq!(
            guardian.decide("git reset --hard"),
            GuardianDecision::Forbidden
        );
        assert_eq!(
            guardian.decide("git reset --hard HEAD~1"),
            GuardianDecision::Forbidden
        );
    }

    #[test]
    fn deny_wins_over_allowlist() {
        // Even allowlisting `rm` must not re-enable `rm -rf /`:
        // the policy evaluation takes the max decision,
        // Forbidden > Allow.
        let guardian = Guardian::from_config(&config_with_allowlist(&["rm"]));
        assert_eq!(guardian.decide("rm -rf /"), GuardianDecision::Forbidden);
    }

    #[test]
    fn read_only_not_allowlisted_is_allowed_via_classifier() {
        let guardian = Guardian::from_config(&AgentConfig::default());
        assert_eq!(guardian.decide("ls -la"), GuardianDecision::Allow);
        assert_eq!(guardian.decide("git status"), GuardianDecision::Allow);
    }

    #[test]
    fn unknown_and_empty_commands_are_not_allowed() {
        let guardian = Guardian::from_config(&AgentConfig::default());
        assert_eq!(
            guardian.decide("frobnicate --flag"),
            GuardianDecision::NeedsApproval
        );
        assert_eq!(guardian.decide(""), GuardianDecision::Forbidden);
        assert_eq!(guardian.decide("   "), GuardianDecision::Forbidden);
        assert_eq!(
            guardian.decide("echo \"unterminated"),
            GuardianDecision::Forbidden
        );
    }

    #[test]
    fn multi_word_allowlist_entry_is_a_prefix() {
        let guardian = Guardian::from_config(&config_with_allowlist(&["cargo test"]));
        assert_eq!(
            guardian.decide("cargo test -p foo"),
            GuardianDecision::Allow
        );
        // `cargo build` is unknown-classified and not allowlisted.
        assert_eq!(
            guardian.decide("cargo build"),
            GuardianDecision::NeedsApproval
        );
    }

    #[test]
    fn policy_from_config_carries_allow_and_deny_prefixes() {
        let policy = policy_from_config(&config_with_allowlist(&["echo"]));
        let allowed =
            policy.check(
                &split_words("echo hi").unwrap(),
                &|words: &[String]| match classify(words) {
                    CommandClass::ReadOnly { .. } => Decision::Allow,
                    _ => Decision::Prompt,
                },
            );
        assert_eq!(allowed.decision, Decision::Allow);
        let denied = policy.check(&split_words("rm -rf /").unwrap(), &|_| Decision::Allow);
        assert_eq!(denied.decision, Decision::Forbidden);
        // The free helper and the Guardian constructor agree on the
        // policy the guardian carries.
        let guardian = from_config(&config_with_allowlist(&["echo"]));
        assert_eq!(
            guardian.policy.get_allowed_prefixes(),
            policy.get_allowed_prefixes()
        );
    }

    #[test]
    fn from_config_skips_empty_allowlist_entries() {
        let guardian = Guardian::from_config(&config_with_allowlist(&["", "   ", "echo"]));
        assert_eq!(guardian.allowlist, vec![vec!["echo".to_owned()]]);
    }
}
