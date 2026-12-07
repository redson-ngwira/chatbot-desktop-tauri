//! Host checks modules: enforcement reporting, writable-check snapshot
//! capture, path-pinned program resolution, bounded output, denial
//! classification, and Seatbelt profile generation (RP-I1..I5/I8, RP-M1).
//! Fresh code; the `code-checks` crate was **rejected** at its RP-E1 gate
//! (`docs/decisions/2026-12-06-code-checks-gate.md`), so these host
//! modules are the end state until a trigger fires.
//!
//! Discipline (§5.6 / RP-A10): logic takes `&Path`/values; Tauri types
//! appear only in command functions (protocol/runner wave). Everything
//! here is fail-closed: without a wired, functionally probed runner the
//! enforcement report is `unavailable` and no check may run (RP-I4).
//! Linux probing is a real bwrap run (RP-I2, runner wave); macOS reports
//! `unavailable-by-policy` until Seatbelt is verified (B-MAC); Windows
//! stays `unavailable` pending the RP-I7 decision (B-WIN). The RP-U14
//! Job Objects surface probe ([`job_objects`]) proves the windows-sys
//! API compiles/runs there without building a runner (RP-I7 gate).

pub mod denial;
pub mod job_objects;
pub mod output;
pub mod programs;
pub mod sandbox;
pub mod seatbelt;
pub mod snapshot;

/// Enforcement strength (RP-I1). Wire names are the protocol payload's;
/// `Partial` exists for a future restricted-token Windows backend and is
/// never reported by this wave's pure decision.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EnforcementLevel {
    Full,
    Partial,
    Unavailable,
}

impl EnforcementLevel {
    pub const fn wire_name(self) -> &'static str {
        match self {
            Self::Full => "full",
            Self::Partial => "partial",
            Self::Unavailable => "unavailable",
        }
    }
}

/// Sandbox backend identity. `None` = no backend exists for this OS.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Backend {
    Bwrap,
    Seatbelt,
    WindowsAcl,
    None,
}

impl Backend {
    pub const fn name(self) -> &'static str {
        match self {
            Self::Bwrap => "bwrap",
            Self::Seatbelt => "seatbelt",
            Self::WindowsAcl => "windows-acl",
            Self::None => "none",
        }
    }
}

/// Operating-system class for the pure enforcement decision.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OsClass {
    Linux,
    Macos,
    Windows,
    Other,
}

/// The host OS class, from compile-time cfg only (no runtime probe here).
pub const fn os_class() -> OsClass {
    #[cfg(target_os = "linux")]
    {
        OsClass::Linux
    }
    #[cfg(target_os = "macos")]
    {
        OsClass::Macos
    }
    #[cfg(target_os = "windows")]
    {
        OsClass::Windows
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
    {
        OsClass::Other
    }
}

/// RP-I1 enforcement report: level + backend + reason. Facts only —
/// this type never grants anything (capability ≠ consent, RP-H6).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EnforcementReport {
    pub level: EnforcementLevel,
    pub backend: Backend,
    pub reason: String,
}

/// Pure RP-I1/I2 decision table, given whether a *functional* probe
/// (real runner execution, not a path-existence check) has passed.
///
/// - Linux: `full` only on a passing probe; otherwise fail-closed.
/// - macOS: `unavailable-by-policy` until Seatbelt is verified on macOS
///   (B-MAC) — a probe result cannot promote it this wave, because no
///   Seatbelt runner is wired or verified here.
/// - Windows: `unavailable` (RP-I7 decision pending, B-WIN).
/// - Other: `unavailable`, no backend.
pub fn enforcement_for(os: OsClass, functional_probe_passed: bool) -> EnforcementReport {
    match os {
        OsClass::Linux if functional_probe_passed => EnforcementReport {
            level: EnforcementLevel::Full,
            backend: Backend::Bwrap,
            reason: "bwrap functional probe passed".to_owned(),
        },
        OsClass::Linux => EnforcementReport {
            level: EnforcementLevel::Unavailable,
            backend: Backend::Bwrap,
            reason: "bwrap functional probe did not pass; no checks run".to_owned(),
        },
        OsClass::Macos => EnforcementReport {
            level: EnforcementLevel::Unavailable,
            backend: Backend::Seatbelt,
            reason: "Seatbelt unverified (B-MAC); unavailable-by-policy".to_owned(),
        },
        OsClass::Windows => EnforcementReport {
            level: EnforcementLevel::Unavailable,
            backend: Backend::WindowsAcl,
            reason: "Windows runner decision pending (RP-I7/B-WIN); unavailable".to_owned(),
        },
        OsClass::Other => EnforcementReport {
            level: EnforcementLevel::Unavailable,
            backend: Backend::None,
            reason: "no check runner for this OS; unavailable".to_owned(),
        },
    }
}

/// Enforcement for the host OS given a functional-probe result.
pub fn current_enforcement(functional_probe_passed: bool) -> EnforcementReport {
    enforcement_for(os_class(), functional_probe_passed)
}

/// Fail-closed gate (RP-I4): `Some(reason)` refuses all checks unless
/// enforcement is `full`. Re-exported here so the protocol wave has one
/// import home; the logic lives in [`denial`].
pub fn check_refusal(report: &EnforcementReport) -> Option<String> {
    denial::check_refusal(report)
}

#[cfg(test)]
mod tests {
    use super::EnforcementLevel as Level;
    use super::*;

    #[test]
    fn linux_full_only_on_passing_probe() {
        let passed = enforcement_for(OsClass::Linux, true);
        assert_eq!(passed.level, Level::Full);
        assert_eq!(passed.backend, Backend::Bwrap);
        assert!(check_refusal(&passed).is_none());
        let failed = enforcement_for(OsClass::Linux, false);
        assert_eq!(failed.level, Level::Unavailable);
        assert_eq!(failed.backend, Backend::Bwrap);
        assert!(check_refusal(&failed).is_some());
    }

    #[test]
    fn macos_and_windows_stay_unavailable_by_policy() {
        for os in [OsClass::Macos, OsClass::Windows] {
            for probe in [true, false] {
                let report = enforcement_for(os, probe);
                assert_eq!(report.level, Level::Unavailable, "{os:?} probe={probe}");
                assert!(!report.reason.is_empty());
                assert!(check_refusal(&report).is_some());
            }
        }
        assert_eq!(
            enforcement_for(OsClass::Macos, true).backend,
            Backend::Seatbelt
        );
        assert_eq!(
            enforcement_for(OsClass::Windows, true).backend,
            Backend::WindowsAcl
        );
        let other = enforcement_for(OsClass::Other, true);
        assert_eq!(other.backend, Backend::None);
        assert_eq!(other.level.wire_name(), "unavailable");
    }

    #[test]
    fn wire_names_are_the_protocol_literals() {
        assert_eq!(Level::Full.wire_name(), "full");
        assert_eq!(Level::Partial.wire_name(), "partial");
        assert_eq!(Backend::Bwrap.name(), "bwrap");
        assert_eq!(Backend::WindowsAcl.name(), "windows-acl");
        assert_eq!(Backend::None.name(), "none");
    }
}
