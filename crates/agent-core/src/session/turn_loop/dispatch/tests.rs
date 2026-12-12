use super::*;
use crate::tools::handlers::temp_root;
use redchats_config::AgentConfig;
use redchats_sandboxing::detect_backend;
use redchats_tools::builtin_specs;

fn registry() -> ToolRegistry {
    let mut registry = ToolRegistry::new();
    for spec in builtin_specs() {
        let _ = registry.register(spec);
    }
    registry
}

#[test]
fn code_catalogue_aliases_dispatch_and_host_tools_refuse() {
    let root = temp_root("dispatch-aliases");
    std::fs::write(root.join("hello.txt"), "needle here\n").expect("fixture");
    let large_file = format!("{}\nsecond line\nthird line\n", "a".repeat(300 * 1024));
    std::fs::write(root.join("large.txt"), large_file).expect("large source fixture");
    let source = root.join("source");
    std::fs::create_dir(&source).expect("fixture directory");
    std::fs::write(source.join(".gitignore"), "skip.txt\n").expect("ignore fixture");
    for name in ["show.txt", "skip.txt", "other.log"] {
        std::fs::write(source.join(name), "value_42\n").expect("search fixture");
    }
    let handlers = ToolHandlers::new(root.clone()).expect("handlers");
    let guardian = Guardian::from_config(&AgentConfig::default());
    let policy = guardian.policy.clone();
    let registry = registry();
    let call = |name: &str, args_json: &str| ToolCallReq {
        name: name.to_owned(),
        args_json: args_json.to_owned(),
        id: None,
    };
    let mut service = SessionService::new();
    let session = service.create("t", "now", None);
    let ctx = service.begin_turn(
        &session.id,
        "m",
        redchats_config::ApprovalMode::default(),
        root.clone(),
    );
    let mut run = |c: &ToolCallReq| {
        dispatch_tool(
            c,
            &handlers,
            &guardian,
            &policy,
            &registry,
            &mut service,
            &ctx,
            None,
            0,
            &mut Vec::new(),
            &TurnCancel::default(),
            None,
            &mut None,
        )
    };

    // read_document rides the read_file handler.
    match run(&call("read_document", r#"{"path":"hello.txt"}"#)) {
        DispatchOutcome::Done(text) => assert!(text.contains("needle here"), "{text}"),
        _ => panic!("read_document alias must succeed"),
    }
    match run(&call("read_file", r#"{"path":"large.txt","startLine":2,"lineCount":1}"#)) {
        DispatchOutcome::Done(text) => assert_eq!(text, "Lines 2–2:\nsecond line"),
        _ => panic!("a range inside a large source file must be readable"),
    }
    match run(&call("read_file", r#"{"path":"large.txt"}"#)) {
        DispatchOutcome::Done(text) => {
            assert!(text.contains("Long line clipped"), "{text}");
            assert!(text.contains("startLine: 2"), "{text}");
        }
        _ => panic!("large source lines must return a bounded preview"),
    }
    // list_files opens the workspace root; searches use project paths.
    match run(&call("list_files", "{}")) {
        DispatchOutcome::Done(text) => assert!(text.contains("hello.txt"), "{text}"),
        _ => panic!("list_files alias must succeed"),
    }
    match run(&call("find_paths", r#"{"query":"hello"}"#)) {
        DispatchOutcome::Done(text) => assert!(text.contains("hello.txt"), "{text}"),
        _ => panic!("find_paths alias must succeed"),
    }
    match run(&call("search_files", r#"{"query":"needle"}"#)) {
        DispatchOutcome::Done(text) => assert!(text.contains("hello.txt"), "{text}"),
        _ => panic!("search_files alias must succeed"),
    }
    match run(&call("search_files", r#"{"query":"value_[0-9]+","path":"source","include":["*.txt"],"mode":"regex"}"#)) {
        DispatchOutcome::Done(text) => {
            assert!(text.contains("source/show.txt:1:1: value_42"), "{text}");
            assert!(!text.contains("skip.txt"), "{text}");
            assert!(!text.contains("other.log"), "{text}");
        }
        _ => panic!("scoped regex search must succeed"),
    }
    match run(&call("project_matches", r#"{"query":"needle"}"#)) {
        DispatchOutcome::Done(text) => assert!(text.contains("hello.txt"), "{text}"),
        _ => panic!("project_matches alias must succeed"),
    }
    // Host-only tools refuse honestly in the engine loop.
    for name in ["git_status", "project_context", "stage_document"] {
        match run(&call(name, "{}")) {
            DispatchOutcome::Error(detail) => {
                assert_eq!(detail, format!("tool requires host: {name}"));
            }
            _ => panic!("{name} must require host"),
        }
    }
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn sandboxed_shell_echo_is_done_or_error_never_direct_fallback() {
    // Handlers built the way a host honoring
    // `AgentConfig::sandbox` builds them. With bwrap present the
    // sandboxed echo runs (Done); without it the dispatch must
    // be an Error carrying the sandbox reason — which `run_turn`
    // records as an `"error"` tool message — and the command
    // must not have run directly on the host.
    let root = temp_root("dispatch-sandbox-echo");
    let handlers = ToolHandlers::sandboxed_from_config(
        root.clone(),
        &AgentConfig {
            sandbox: true,
            ..AgentConfig::default()
        },
        &[],
    );
    let guardian = Guardian::from_config(&AgentConfig {
        allowlist: vec!["echo".to_owned()],
        ..AgentConfig::default()
    });
    let policy = guardian.policy.clone();
    let outcome = dispatch_shell("echo hello-turn", &handlers, &guardian, &policy, false, false, &TurnCancel::default());
    if detect_backend().available {
        match outcome {
            DispatchOutcome::Done(text) => assert_eq!(text, "hello-turn\n"),
            _ => panic!("expected Done for sandboxed echo"),
        }
    } else {
        match outcome {
            DispatchOutcome::Error(reason) => {
                assert!(reason.contains("bwrap"), "{reason}");
            }
            _ => panic!("expected Error/SandboxUnavailable dispatch"),
        }
    }
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn server_spelled_calls_dispatch_through_translation() {
    let root = temp_root("dispatch-server-spellings");
    std::fs::write(root.join("a.rs"), "old text\n").expect("fixture");
    let handlers = ToolHandlers::new(root.clone()).expect("handlers");
    let guardian = Guardian::from_config(&AgentConfig {
        allowlist: vec!["echo".to_owned()],
        ..AgentConfig::default()
    });
    let policy = guardian.policy.clone();
    let registry = registry();
    let call = |name: &str, args_json: &str, id: Option<&str>| ToolCallReq {
        name: name.to_owned(),
        args_json: args_json.to_owned(),
        id: id.map(str::to_owned),
    };
    let mut service = SessionService::new();
    let session = service.create("t", "now", None);
    let ctx = service.begin_turn(
        &session.id,
        "m",
        redchats_config::ApprovalMode::default(),
        root.clone(),
    );
    let mut run = |c: &ToolCallReq| {
        dispatch_tool(
            c,
            &handlers,
            &guardian,
            &policy,
            &registry,
            &mut service,
            &ctx,
            None,
            0,
            &mut Vec::new(),
            &TurnCancel::default(),
            None,
            &mut None,
        )
    };

    // edit_file{oldText,newText} executes through find/replace.
    match run(&call(
        "edit_file",
        r#"{"path":"a.rs","oldText":"old","newText":"new"}"#,
        Some("srv-1"),
    )) {
        DispatchOutcome::Done(text) => assert!(text.contains("a.rs"), "{text}"),
        _ => panic!("server edit_file spelling must dispatch"),
    }
    assert_eq!(
        std::fs::read_to_string(root.join("a.rs")).unwrap(),
        "new text\n"
    );

    // run_command{program,args} with a spaced arg executes quoted.
    match run(&call(
        "run_command",
        r#"{"program":"echo","args":["hi there"]}"#,
        None,
    )) {
        DispatchOutcome::Done(text) => assert!(text.contains("hi there"), "{text}"),
        DispatchOutcome::NeedsApproval { .. } => {
            panic!("allowlisted echo must not need approval")
        }
        DispatchOutcome::Error(detail) => panic!("run_command echo must run: {detail}"),
        DispatchOutcome::Forbidden { reason } => panic!("run_command echo forbidden: {reason}"),
    }

    match run(&call("create_directory", r#"{"path":"sub"}"#, None)) {
        DispatchOutcome::Done(detail) => assert_eq!(detail, "created directory sub"),
        _ => panic!("create_directory must create the requested directory"),
    }
    assert!(root.join("sub").is_dir());
    assert!(matches!(
        run(&call("create_directory", r#"{"path":"nested/app/migrations"}"#, None)),
        DispatchOutcome::Done(_)
    ));
    assert!(root.join("nested/app/migrations").is_dir());
    assert!(matches!(
        run(&call("create_directory", r#"{"path":"sub"}"#, None)),
        DispatchOutcome::Error(_)
    ));

    // Unknown names are honest errors, never dispatched.
    match run(&call("frobnicate", "{}", None)) {
        DispatchOutcome::Error(detail) => assert!(detail.contains("unknown tool"), "{detail}"),
        _ => panic!("unknown tool must error"),
    }
    let _ = std::fs::remove_dir_all(&root);
}

fn run_identity_case(
    root: &std::path::Path,
    handlers: &ToolHandlers,
    id: Option<&str>,
    args_json: &str,
) -> (Option<String>, Option<String>, Option<String>) {
    use crate::client::{ModelReply, ScriptedModel};
    use crate::session::turn_loop::run_turn;
    use redchats_protocol::Message;

    let guardian = Guardian::from_config(&AgentConfig::default());
    let policy = guardian.policy.clone();
    let mut service = SessionService::new();
    let session = service.create("t", "now", None);
    let ctx = service.begin_turn(
        &session.id,
        "m",
        redchats_config::ApprovalMode::default(),
        root.to_path_buf(),
    );
    let mut model = ScriptedModel::new(vec![
        ModelReply { reasoning: String::new(), text: String::new(),
            tool_calls: vec![ToolCallReq {
                name: "read_file".to_owned(),
                args_json: args_json.to_owned(),
                id: id.map(str::to_owned),
            }],
        },
        ModelReply { reasoning: String::new(), text: "done".into(),
            tool_calls: Vec::new(),
        },
    ]);
    let mut events = Vec::new();
    run_turn(
        &mut service,
        &ctx,
        "read it",
        &mut model,
        handlers,
        &guardian,
        &policy,
        4,
        &mut events,
    )
    .expect("run_turn");
    let messages = service.messages(&ctx.thread_id);
    match &messages[1] {
        Message::Tool {
            call_id,
            name,
            args_json,
            ..
        } => (call_id.clone(), name.clone(), args_json.clone()),
        other => panic!("expected tool row, got {other:?}"),
    }
}

#[test]
fn server_supplied_call_id_is_stored_verbatim_on_tool_row() {
    let root = temp_root("dispatch-stored-identity");
    std::fs::write(root.join("notes.txt"), "alpha\n").expect("fixture");
    let handlers = ToolHandlers::new(root.clone()).expect("handlers");
    let args = r#"{"path":"notes.txt","startLine":1,"lineCount":1}"#;
    let (call_id, name, stored_args) = run_identity_case(&root, &handlers, Some("srv-42"), args);
    assert_eq!(call_id.as_deref(), Some("srv-42"));
    assert_eq!(name.as_deref(), Some("read_file"));
    assert_eq!(stored_args.as_deref(), Some(args));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn missing_call_id_synthesises_stable_turn_scoped_id_on_tool_row() {
    let root = temp_root("dispatch-synthesised-identity");
    std::fs::write(root.join("notes.txt"), "alpha\n").expect("fixture");
    let handlers = ToolHandlers::new(root.clone()).expect("handlers");
    let (call_id, name, _) = run_identity_case(&root, &handlers, None, r#"{"path":"notes.txt"}"#);
    assert_eq!(call_id.as_deref(), Some("call-1-1"));
    assert_eq!(name.as_deref(), Some("read_file"));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn runserver_via_shell_redirects_to_start_dev_server() {
    let root = temp_root("dispatch-server-redirect");
    let handlers = ToolHandlers::new(root.clone()).expect("handlers");
    let guardian = Guardian::from_config(&AgentConfig::default());
    let policy = guardian.policy.clone();
    let registry = registry();
    let mut service = SessionService::new();
    let session = service.create("t", "now", None);
    let ctx = service.begin_turn(
        &session.id,
        "m",
        redchats_config::ApprovalMode::default(),
        root.clone(),
    );
    let call = ToolCallReq {
        name: "run_command".into(),
        args_json: r#"{"program":"python3","args":["manage.py","runserver","127.0.0.1:8000"]}"#.into(),
        id: None,
    };
    let outcome = dispatch_tool(
        &call, &handlers, &guardian, &policy, &registry, &mut service, &ctx, None, 0,
        &mut Vec::new(), &TurnCancel::default(), None, &mut None,
    );
    match outcome {
        DispatchOutcome::Error(detail) => {
            assert!(detail.contains("start_dev_server"), "{detail}");
            assert!(detail.contains("\"port\":8000"), "{detail}");
        }
        _ => panic!("expected dev-server redirect error"),
    }
    // Explicit background=true is the sanctioned escape hatch: no
    // redirect (here it refuses honestly — no log dir configured).
    let bg_call = ToolCallReq {
        name: "run_command".into(),
        args_json: r#"{"program":"python3","args":["manage.py","runserver","127.0.0.1:8000"],"background":true}"#.into(),
        id: None,
    };
    let outcome = dispatch_tool(
        &bg_call, &handlers, &guardian, &policy, &registry, &mut service, &ctx, None, 0,
        &mut Vec::new(), &TurnCancel::default(), None, &mut None,
    );
    match outcome {
        // Guardian gate runs first: mutating + not allowlisted stays
        // NeedsApproval even with background=true (approval applies
        // to the background launch too, as in Cursor run modes).
        DispatchOutcome::NeedsApproval { .. } => {}
        _ => panic!("expected NeedsApproval before handler background check"),
    }
    let _ = std::fs::remove_dir_all(&root);
}
