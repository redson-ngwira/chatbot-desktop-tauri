//! Pure preset/policy types — corrected pure core of the rejected
//! `code-runtime` crate (RP-B4, RP-H1). Presets are [`AgentMode`] ×
//! [`Permissions`] data; [`Preset::Custom`] is derived, never stored.
//! Ticket minting/dispatch/checkpoints stay host modules (no store,
//! channel, or run references here). [`GrantKey`] has exactly two shapes
//! (exact-file edit, program+args-prefix check — RP-H3); there is no
//! directory-scoped variant, so directory-wide grants are inexpressible.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// Agent mode axis. Lowercase wire names (`ask`, `plan`, `build`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AgentMode {
    Ask,
    Plan,
    Build,
}

/// Permission toggles axis.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Permissions {
    pub stage_edits: bool,
    pub run_checks: bool,
}

impl Permissions {
    pub const fn new(stage_edits: bool, run_checks: bool) -> Self {
        Self {
            stage_edits,
            run_checks,
        }
    }
}

/// Tool-kind axis: the only partition the barrier rules name (RP-H7) —
/// reads overlap, edits and checks are barriers.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ToolKind {
    Read,
    Edit,
    Check,
}

/// A human/tool decision on a ticket. Lowercase wire names.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Decision {
    Automatic,
    Once,
    Always,
    Decline,
}

/// What a call requires before it may run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Requirement {
    Automatic,
    NeedsApproval,
    Forbidden,
}

/// Verdict of [`approval_outcome`]; only `Declined`/`Forbidden` refuse.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ApprovalOutcome {
    Automatic,
    GrantedByAlways,
    ApprovedOnce,
    ApproveAndRemember,
    Declined,
    Forbidden,
}

/// What one call requires, from mode × toggles × kind (full matrix):
/// reads are automatic in every mode; Ask/Plan forbid edits and checks;
/// Build requires its toggle, and a toggled-on call still needs approval.
pub fn requirement(mode: AgentMode, permissions: Permissions, kind: ToolKind) -> Requirement {
    if kind == ToolKind::Read {
        return Requirement::Automatic;
    }
    if mode != AgentMode::Build {
        return Requirement::Forbidden;
    }
    let toggled = match kind {
        ToolKind::Edit => permissions.stage_edits,
        ToolKind::Check => permissions.run_checks,
        ToolKind::Read => unreachable!("read handled above"),
    };
    if toggled {
        Requirement::NeedsApproval
    } else {
        Requirement::Forbidden
    }
}

/// Pure approval verdict, fail-closed (RP-H4): missing/`Automatic`
/// decisions decline. A standing Always grant satisfies only this
/// preset-level requirement, never a host human checkpoint (RP-H2).
pub fn approval_outcome(
    req: Requirement,
    decision: Option<Decision>,
    granted: bool,
) -> ApprovalOutcome {
    match req {
        Requirement::Forbidden => ApprovalOutcome::Forbidden,
        Requirement::Automatic => ApprovalOutcome::Automatic,
        Requirement::NeedsApproval => {
            if granted {
                return ApprovalOutcome::GrantedByAlways;
            }
            match decision {
                Some(Decision::Once) => ApprovalOutcome::ApprovedOnce,
                Some(Decision::Always) => ApprovalOutcome::ApproveAndRemember,
                Some(Decision::Decline) | Some(Decision::Automatic) | None => {
                    ApprovalOutcome::Declined
                }
            }
        }
    }
}

/// A key-scoped Always grant (RP-H3). Strictly narrower than a whole-kind
/// grant: exact checked relative path for edits, catalog-resolved program
/// path + args prefix for checks. No directory variant exists.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum GrantKey {
    EditFile {
        path: PathBuf,
    },
    CheckProgram {
        program: PathBuf,
        args_prefix: Vec<String>,
    },
}

impl GrantKey {
    /// Grant for edits to exactly `path` (the checked relative path).
    pub fn edit_file(path: impl Into<PathBuf>) -> Self {
        Self::EditFile { path: path.into() }
    }

    /// Grant for checks on `program` whose argv starts with `args_prefix`.
    pub fn check_program(program: impl Into<PathBuf>, args_prefix: Vec<String>) -> Self {
        Self::CheckProgram {
            program: program.into(),
            args_prefix,
        }
    }

    /// True iff this is an edit grant for exactly `path` and `kind` is Edit.
    pub fn allows_file(&self, kind: ToolKind, path: &Path) -> bool {
        matches!(self, Self::EditFile { path: granted } if kind == ToolKind::Edit && granted == path)
    }

    /// True iff this check grant covers `program` + `args` prefix.
    pub fn allows_program(&self, program: &Path, args: &[String]) -> bool {
        match self {
            Self::CheckProgram {
                program: granted,
                args_prefix,
            } => granted == program && args.starts_with(args_prefix),
            Self::EditFile { .. } => false,
        }
    }
}

/// Named preset bundles. `Custom` is derived for display, never stored.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Preset {
    Ask,
    Plan,
    Build,
    Custom,
}

/// The stored bundle for a named preset; `Custom` has none (derived only).
pub fn preset_bundle(preset: Preset) -> Option<(AgentMode, Permissions)> {
    match preset {
        Preset::Ask => Some((AgentMode::Ask, Permissions::new(false, false))),
        Preset::Plan => Some((AgentMode::Plan, Permissions::new(false, false))),
        Preset::Build => Some((AgentMode::Build, Permissions::new(true, true))),
        Preset::Custom => None,
    }
}

/// Derive the display preset for a stored mode×toggles pair.
pub fn preset_for(mode: AgentMode, permissions: Permissions) -> Preset {
    for preset in [Preset::Ask, Preset::Plan, Preset::Build] {
        if preset_bundle(preset) == Some((mode, permissions)) {
            return preset;
        }
    }
    Preset::Custom
}

#[cfg(test)]
mod tests {
    use super::AgentMode::{Ask, Build, Plan};
    use super::ApprovalOutcome as Out;
    use super::Decision as Dec;
    use super::Requirement as Req;
    use super::ToolKind::{Check, Edit, Read};
    use super::*;

    #[test]
    fn full_requirement_matrix() {
        let off = Permissions::new(false, false);
        let on = Permissions::new(true, true);
        for mode in [Ask, Plan] {
            assert_eq!(requirement(mode, on, Read), Req::Automatic);
            assert_eq!(requirement(mode, on, Edit), Req::Forbidden);
            assert_eq!(requirement(mode, on, Check), Req::Forbidden);
        }
        let cases = [
            (on, Read, Req::Automatic),
            (on, Edit, Req::NeedsApproval),
            (on, Check, Req::NeedsApproval),
            (off, Read, Req::Automatic),
            (off, Edit, Req::Forbidden),
            (off, Check, Req::Forbidden),
        ];
        for (perms, kind, want) in cases {
            assert_eq!(requirement(Build, perms, kind), want);
        }
        let mixed = Permissions::new(true, false);
        assert_eq!(requirement(Build, mixed, Check), Req::Forbidden);
        let mixed = Permissions::new(false, true);
        assert_eq!(requirement(Build, mixed, Edit), Req::Forbidden);
    }

    #[test]
    fn approval_outcomes_fail_closed() {
        let cases = [
            (Req::Automatic, None, false, Out::Automatic),
            (Req::Forbidden, Some(Dec::Once), true, Out::Forbidden),
            (Req::NeedsApproval, None, false, Out::Declined),
            (
                Req::NeedsApproval,
                Some(Dec::Automatic),
                false,
                Out::Declined,
            ),
            (Req::NeedsApproval, Some(Dec::Decline), false, Out::Declined),
            (
                Req::NeedsApproval,
                Some(Dec::Once),
                false,
                Out::ApprovedOnce,
            ),
            (
                Req::NeedsApproval,
                Some(Dec::Always),
                false,
                Out::ApproveAndRemember,
            ),
            (Req::NeedsApproval, None, true, Out::GrantedByAlways),
        ];
        for (req, decision, granted, want) in cases {
            assert_eq!(approval_outcome(req, decision, granted), want);
        }
    }

    #[test]
    fn grants_are_scoped_by_path_and_program_prefix() {
        let grant = GrantKey::edit_file("src/a.rs");
        assert!(grant.allows_file(Edit, Path::new("src/a.rs")));
        assert!(!grant.allows_file(Edit, Path::new("src/b.rs")));
        assert!(!grant.allows_file(Read, Path::new("src/a.rs")));
        assert!(!grant.allows_program(Path::new("/usr/bin/cargo"), &[]));
        let check = GrantKey::check_program("/usr/bin/cargo", vec!["test".into()]);
        let cargo = Path::new("/usr/bin/cargo");
        assert!(check.allows_program(cargo, &["test".into(), "x".into()]));
        assert!(!check.allows_program(cargo, &["build".into()]));
        assert!(!check.allows_program(Path::new("/usr/bin/rustc"), &["test".into()]));
        assert!(!check.allows_file(Check, Path::new("Cargo.toml")));
    }

    #[test]
    fn presets_derive_custom_and_serialise_lowercase() {
        assert_eq!(preset_for(Ask, Permissions::new(false, false)), Preset::Ask);
        assert_eq!(
            preset_for(Build, Permissions::new(true, true)),
            Preset::Build
        );
        assert_eq!(
            preset_for(Build, Permissions::new(true, false)),
            Preset::Custom
        );
        assert_eq!(preset_bundle(Preset::Custom), None);
        assert_eq!(serde_json::to_string(&Ask).unwrap(), "\"ask\"");
        assert_eq!(serde_json::to_string(&Edit).unwrap(), "\"edit\"");
        assert_eq!(serde_json::to_string(&Dec::Always).unwrap(), "\"always\"");
    }
}
