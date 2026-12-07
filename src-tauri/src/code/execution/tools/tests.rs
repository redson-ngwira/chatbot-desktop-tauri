//! Tests for tool parsing, check planning, and the sandbox seam.

use super::super::super::checks;
use super::*;
use redchats_code_core::policy::ToolKind;

#[test]
fn parse_rejects_unknown_fields_and_unknown_tools() {
    let ok = parse_call("read_file", &serde_json::json!({"path": "a.txt"})).unwrap();
    assert_eq!(ok.0.kind, ToolKind::Read);
    assert!(
        parse_call(
            "read_file",
            &serde_json::json!({"path": "a.txt", "evil": 1})
        )
        .is_err()
    );
    assert!(parse_call("read_file", &serde_json::json!({})).is_err());
    assert!(parse_call("nope", &serde_json::json!({})).is_err());
    let via_string = parse_call("list_files", &serde_json::json!("{\"path\": null}")).unwrap();
    assert_eq!(via_string.1, "{\"path\":null}");
}
#[test]
fn check_planning_never_resolves_from_cwd_or_path() {
    let catalog = checks::programs::Catalog::default();
    let rel = RunProjectCommandArgs {
        program: "./cargo".into(),
        args: vec![],
        writable: false,
    };
    assert!(plan_check(&catalog, &rel).is_err());
    let missing = RunProjectCommandArgs {
        program: "definitely-missing-binary-xyz".into(),
        args: vec![],
        writable: false,
    };
    assert!(plan_check(&catalog, &missing).is_err());
}
#[test]
fn unavailable_sandbox_is_fail_closed() {
    let sandbox = UnavailableCheckSandbox;
    assert!(!sandbox.probe());
    assert!(
        checks::current_enforcement(sandbox.probe()).level == checks::EnforcementLevel::Unavailable
    );
}
