//! Host execution-capability facts.
//!
//! [`ExecutionCapabilities`] mirrors `bridge/shapes/run.ts`
//! (`code_execution_capabilities` payload, RP-I1 triple) field-for-
//! field: facts only, never a grant. Enforcement strength and
//! sandbox backend keep their wire spellings (`full`/`partial`/
//! `unavailable`; `bwrap`/`seatbelt`/`windows-acl`/`none`).

use serde::{Deserialize, Serialize};

/// Enforcement strength (run.ts `EnforcementLevel`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EnforcementLevel {
    Full,
    Partial,
    Unavailable,
}

/// Sandbox backend identity (run.ts `SandboxBackend`); `none` = no backend.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SandboxBackend {
    Bwrap,
    Seatbelt,
    WindowsAcl,
    None,
}

/// `code_execution_capabilities` payload (run.ts `ExecutionCapabilities`).
/// "Available but no tools" (`tools: []` under `full`) is distinct
/// from `unavailable` enforcement.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutionCapabilities {
    pub enforcement: EnforcementLevel,
    pub backend: SandboxBackend,
    pub reason: String,
    pub check_programs: Vec<String>,
    pub writable_checks: bool,
    pub tools: Vec<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn capabilities_wire_spellings() {
        let caps = ExecutionCapabilities {
            enforcement: EnforcementLevel::Full,
            backend: SandboxBackend::WindowsAcl,
            reason: "probed".into(),
            check_programs: vec!["cargo".into()],
            writable_checks: true,
            tools: vec!["read_file".into()],
        };
        let json = serde_json::to_string(&caps).unwrap();
        assert_eq!(
            json,
            r#"{"enforcement":"full","backend":"windows-acl","reason":"probed","checkPrograms":["cargo"],"writableChecks":true,"tools":["read_file"]}"#
        );
        assert_eq!(
            serde_json::from_str::<ExecutionCapabilities>(&json).unwrap(),
            caps
        );
    }
}
