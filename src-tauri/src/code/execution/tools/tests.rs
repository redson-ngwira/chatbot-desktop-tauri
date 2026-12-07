//! Tests for tool parsing, check planning, and the sandbox seam.

use super::super::super::checks;
use super::super::super::extensions::mcp::{McpGrant, McpServerConfig, McpTransport};
use super::super::super::state::CodeState;
use super::super::{begin_at, execute_at, prepare_at};
use super::*;
use redchats_code_core::policy::{AgentMode, Decision, Permissions, ToolKind};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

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
fn parse_accepts_mcp_names_as_check_with_passthrough_args() {
    let (parsed, canonical) =
        parse_call("mcp__docs__echo", &json!({"text": "hi", "n": 1})).unwrap();
    assert_eq!(parsed.kind, ToolKind::Check, "MCP rides the Check matrix");
    match &parsed.args {
        ToolArgs::Mcp(a) => {
            assert_eq!(a.server, "docs");
            assert_eq!(a.tool, "echo");
            assert_eq!(
                a.arguments, "{\"n\":1,\"text\":\"hi\"}",
                "canonical passthrough"
            );
        }
        other => panic!("expected Mcp args, got {other:?}"),
    }
    assert_eq!(canonical, "{\"n\":1,\"text\":\"hi\"}");
    // JSON-string arguments take the same path.
    let via_string = parse_call("mcp__docs__echo", &json!("{\"text\":\"hi\"}")).unwrap();
    assert_eq!(via_string.0.kind, ToolKind::Check);
}

#[test]
fn parse_rejects_malformed_mcp_names_nonobject_and_oversize_args() {
    for bad in [
        "mcp__",
        "mcp__docs",
        "mcp__docs__",
        "mcp____echo",
        "mcp__docs__a__b",
    ] {
        let err = parse_call(bad, &json!({})).unwrap_err();
        assert!(err.contains("malformed mcp tool name"), "{bad}: {err}");
    }
    assert!(
        parse_call("mcp__docs__echo", &json!([1, 2])).is_err(),
        "object only"
    );
    let err = parse_call("mcp__docs__echo", &json!({"x": "y".repeat(33_000)})).unwrap_err();
    assert!(
        err.contains("32 KiB"),
        "host cap mirrors session cap: {err}"
    );
}

/// Scripted fake MCP server (extensions test pattern; no network).
struct FakeMcp;
impl FakeMcp {
    fn one_tool() -> Self {
        Self
    }
}
impl McpTransport for FakeMcp {
    fn request(&mut self, method: &str, _params: Value) -> Result<Value, String> {
        match method {
            "initialize" => {
                Ok(json!({"protocolVersion": "2024-11-05", "capabilities": {"tools": {}}}))
            }
            "tools/list" => Ok(
                json!({"tools": [{"name": "echo", "description": "echo text", "inputSchema": {"type": "object"}}]}),
            ),
            "tools/call" => Ok(json!({"content": [{"type": "text", "text": "echoed"}]})),
            other => Err(format!("unexpected method {other}")),
        }
    }
    fn notify(&mut self, _method: &str, _params: Value) -> Result<(), String> {
        Ok(())
    }
}

fn temp(tag: &str) -> PathBuf {
    static N: AtomicU64 = AtomicU64::new(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-tools-mcp-{tag}-{}-{}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

/// State with server `docs` registered+connected; grant for account
/// `acct` (the dispatch session identity) only when `granted`.
fn mcp_state(granted: bool) -> (CodeState, PathBuf) {
    let root = temp("root");
    let state = CodeState::new();
    state
        .with_mcp(|supervisor| {
            supervisor.register(McpServerConfig::new("docs", "docs").opt_in("fake", vec![]));
            supervisor.connect("docs", Box::new(FakeMcp::one_tool()))?;
            if granted {
                supervisor.grant(McpGrant::new("docs", "acct", "echo"));
            }
            Ok(())
        })
        .unwrap();
    (state, root)
}

fn begin_mcp_run(state: &CodeState, root: &Path) {
    begin_at(
        state,
        "acct",
        AgentMode::Build,
        Some(Permissions::new(true, true)),
        root,
    )
    .unwrap();
}

fn prepare_echo(state: &CodeState, root: &Path, call_id: &str) -> String {
    let catalog = checks::programs::Catalog::default();
    let prepared = prepare_at(
        state,
        &catalog,
        call_id,
        "mcp__docs__echo",
        &json!({"text": "hi"}),
    )
    .unwrap();
    assert_eq!(prepared.kind, "check");
    assert!(
        prepared.needs_approval,
        "Build+run_checks still needs approval"
    );
    let _ = root;
    prepared.ticket_id
}

#[test]
fn mcp_ticket_end_to_end_call_result_and_single_use() {
    let (state, root) = mcp_state(true);
    begin_mcp_run(&state, &root);
    let catalog = checks::programs::Catalog::default();
    let ticket = prepare_echo(&state, &root, "c1");
    let result = execute_at(&state, &root, &catalog, &ticket, Some(Decision::Once), None).unwrap();
    assert!(result.ok, "execute ok: {:?}", result.error);
    let output = result.output.unwrap();
    assert_eq!(output["content"][0]["text"], "echoed");
    // Single-use: the same ticket refuses a second execute.
    assert!(execute_at(&state, &root, &catalog, &ticket, Some(Decision::Once), None).is_err());
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn mcp_grant_refusal_and_not_configured_refusal_are_named() {
    // Connected but ungranted: exact (server x session x tool) refusal.
    let (state, root) = mcp_state(false);
    begin_mcp_run(&state, &root);
    let catalog = checks::programs::Catalog::default();
    let ticket = prepare_echo(&state, &root, "c1");
    let refused = execute_at(&state, &root, &catalog, &ticket, Some(Decision::Once), None).unwrap();
    assert!(!refused.ok);
    let error = refused.error.unwrap();
    assert!(
        error.contains("no standing grant"),
        "grant refusal named: {error}"
    );
    let _ = std::fs::remove_dir_all(&root);

    // Nothing configured at all: named "not configured", never a panic.
    let root = temp("root");
    let state = CodeState::new();
    begin_mcp_run(&state, &root);
    let ticket = prepare_echo(&state, &root, "c1");
    let refused = execute_at(&state, &root, &catalog, &ticket, Some(Decision::Once), None).unwrap();
    assert!(!refused.ok);
    let error = refused.error.unwrap();
    assert!(
        error.contains("is not configured"),
        "not-configured refusal named: {error}"
    );
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn mcp_stale_generation_pin_refuses_at_dispatch() {
    let (state, root) = mcp_state(true);
    // Swap to generation 2; a caller still pinned to 1 refuses stale.
    let generation = state
        .with_mcp(|supervisor| supervisor.connect("docs", Box::new(FakeMcp::one_tool())))
        .unwrap();
    assert_eq!(generation, 2);
    let err = super::dispatch::dispatch_mcp(
        &state,
        "acct",
        "mcp__docs__echo",
        &json!({"text": "hi"}),
        Some(1),
    )
    .unwrap_err();
    assert!(
        err.contains("stale mcp generation"),
        "stale refusal named: {err}"
    );
    // The current pin (and the dispatch default, pin-current) succeed.
    assert!(
        super::dispatch::dispatch_mcp(
            &state,
            "acct",
            "mcp__docs__echo",
            &json!({"text": "hi"}),
            Some(2),
        )
        .is_ok()
    );
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn unavailable_sandbox_is_fail_closed() {
    let sandbox = UnavailableCheckSandbox;
    assert!(!sandbox.probe());
    assert!(
        checks::current_enforcement(sandbox.probe()).level == checks::EnforcementLevel::Unavailable
    );
}
