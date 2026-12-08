use super::*;
use std::path::{Path, PathBuf};

use redchats_code_core::policy::ApprovalOutcome;
use redchats_protocol::Message as ProtocolMessage;
use serde_json::json;

use crate::agent::sessions;

fn temp_root(tag: &str) -> PathBuf {
    static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let root = std::env::temp_dir().join(format!(
        "redchats-agent-tickets-{tag}-{}-{n}",
        std::process::id()
    ));
    std::fs::create_dir_all(&root).expect("create temp root");
    root
}

fn temp_state(tag: &str) -> (AgentState, PathBuf) {
    static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    // Per-test subdir: the derived grants.json (beside the store)
    // must stay isolated from other tests' grants.
    let dir = std::env::temp_dir().join(format!(
        "redchats-agent-tickets-state-{tag}-{}-{n}",
        std::process::id()
    ));
    std::fs::create_dir_all(&dir).expect("create temp state dir");
    let path = dir.join("store.json");
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_file(dir.join("grants.json"));
    (AgentState::with_store_path(path.clone()), path)
}

fn grants_path_for(store: &Path) -> PathBuf {
    store.parent().expect("store parent").join("grants.json")
}

fn begin(
    state: &AgentState,
    root: &Path,
    mode: AgentMode,
    permissions: Permissions,
) -> BeginRunResult {
    begin_run_inner(
        state,
        "acct".to_owned(),
        root.display().to_string(),
        mode,
        Some(permissions),
    )
    .expect("begin run")
}

#[test]
fn begin_prepare_execute_read_file_roundtrip_and_consumed_once() {
    let root = temp_root("read");
    std::fs::write(root.join("hello.txt"), "hello tickets\n").expect("fixture");
    let (state, store) = temp_state("read");

    let begun = begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );
    assert!(begun.run_id.starts_with("run-"), "{}", begun.run_id);
    let begun_json = serde_json::to_value(&begun).unwrap();
    assert_eq!(begun_json["runId"], begun.run_id);
    assert_eq!(begun_json["root"], root.display().to_string());
    assert_eq!(begun_json["mode"], "build");
    assert_eq!(begun_json["permissions"]["stageEdits"], true);
    assert_eq!(begun_json["permissions"]["runChecks"], true);

    let prepared = prepare_tool_inner(
        &state,
        "call-1".to_owned(),
        "read_file".to_owned(),
        json!({"path": "hello.txt"}),
    )
    .unwrap();
    assert!(prepared.ticket_id.starts_with("ticket-"));
    assert_eq!(prepared.call_id, "call-1");
    assert_eq!(prepared.tool, "read_file");
    assert_eq!(prepared.kind, ToolKind::Read);
    assert_eq!(prepared.requirement, Requirement::Automatic);
    assert!(!prepared.needs_approval);
    assert_eq!(prepared.grant_key, None);
    let prepared_json = serde_json::to_value(&prepared).unwrap();
    let mut keys: Vec<&str> = prepared_json
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort_unstable();
    assert_eq!(
        keys,
        [
            "callId",
            "grantKey",
            "kind",
            "needsApproval",
            "requirement",
            "ticketId",
            "tool"
        ]
    );
    assert_eq!(prepared_json["grantKey"], Value::Null);

    let result = execute_tool_inner(&state, &prepared.ticket_id, None, None, None).unwrap();
    assert!(result.ok, "{result:?}");
    assert_eq!(result.call_id, "call-1");
    assert_eq!(result.tool, "read_file");
    assert_eq!(result.output, Some(json!("hello tickets")));
    assert_eq!(result.error, None);
    assert_eq!(result.trace.ticket_id, prepared.ticket_id);
    assert_eq!(result.trace.kind, ToolKind::Read);
    assert_eq!(result.trace.requirement, Requirement::Automatic);
    assert_eq!(result.trace.outcome, ApprovalOutcome::Automatic);

    let second = execute_tool_inner(&state, &prepared.ticket_id, None, None, None).unwrap_err();
    assert!(second.contains("already consumed"), "{second}");

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn decline_does_not_execute_and_consumes_the_ticket() {
    let root = temp_root("decline");
    let (state, store) = temp_state("decline");
    let begun = begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );
    assert!(begun.run_id.starts_with("run-"));

    let prepared = prepare_tool_inner(
        &state,
        "call-1".to_owned(),
        "write_file".to_owned(),
        json!({"path": "marker.txt", "content": "x"}),
    )
    .unwrap();
    assert_eq!(prepared.kind, ToolKind::Edit);
    assert_eq!(prepared.requirement, Requirement::NeedsApproval);
    assert!(prepared.needs_approval);
    assert_eq!(
        prepared.grant_key,
        Some(GrantKeyDto::EditFile {
            path: "marker.txt".to_owned()
        })
    );

    let result = execute_tool_inner(
        &state,
        &prepared.ticket_id,
        Some(Decision::Decline),
        Some("no thanks".to_owned()),
        None,
    )
    .unwrap();
    assert!(!result.ok);
    assert_eq!(result.error.as_deref(), Some("no thanks"));
    assert_eq!(result.trace.outcome, ApprovalOutcome::Declined);
    assert!(
        !root.join("marker.txt").exists(),
        "declined write must not run"
    );

    let second =
        execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Once), None, None).unwrap_err();
    assert!(second.contains("already consumed"), "{second}");
    assert!(!root.join("marker.txt").exists());

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn automatic_shell_needs_approval_unconsumed_then_once_executes() {
    let root = temp_root("shell");
    let (state, store) = temp_state("shell");
    begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );

    let prepared = prepare_tool_inner(
        &state,
        "call-1".to_owned(),
        "shell".to_owned(),
        json!({"command": "touch marker.txt"}),
    )
    .unwrap();
    assert_eq!(prepared.kind, ToolKind::Check);
    assert_eq!(prepared.requirement, Requirement::NeedsApproval);
    assert!(prepared.needs_approval);
    assert_eq!(
        prepared.grant_key,
        Some(GrantKeyDto::CheckProgram {
            program: "touch".to_owned(),
            args_prefix: vec!["marker.txt".to_owned()],
        })
    );

    // Automatic: nothing runs, ticket stays alive for the approval.
    let first =
        execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Automatic), None, None).unwrap();
    assert!(!first.ok);
    let error = first.error.clone().expect("needs-approval error");
    assert!(error.starts_with("needs approval"), "{error}");
    assert_eq!(first.trace.requirement, Requirement::NeedsApproval);
    assert!(!root.join("marker.txt").exists(), "touch must not have run");

    // Same ticket, explicit once approval: executes and consumes.
    let second =
        execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Once), None, None).unwrap();
    assert!(second.ok, "{second:?}");
    assert_eq!(second.trace.outcome, ApprovalOutcome::ApprovedOnce);
    assert!(root.join("marker.txt").exists(), "approved touch must run");

    let third =
        execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Once), None, None).unwrap_err();
    assert!(third.contains("already consumed"), "{third}");

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn end_run_clears_tickets_and_is_idempotent() {
    let root = temp_root("end");
    std::fs::write(root.join("a.txt"), "a\n").expect("fixture");
    let (state, store) = temp_state("end");
    let begun = begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );
    let prepared = prepare_tool_inner(
        &state,
        "call-1".to_owned(),
        "read_file".to_owned(),
        json!({"path": "a.txt"}),
    )
    .unwrap();

    let ended = end_run_inner(&state, &begun.run_id).unwrap();
    assert_eq!(ended.run_id, begun.run_id);
    assert!(ended.ended);
    assert!(!ended.was_executing);
    let ended_json = serde_json::to_value(&ended).unwrap();
    assert_eq!(ended_json["runId"], begun.run_id);
    assert_eq!(ended_json["ended"], true);
    assert_eq!(ended_json["wasExecuting"], false);

    let execute = execute_tool_inner(&state, &prepared.ticket_id, None, None, None).unwrap_err();
    assert!(execute.contains("unknown ticket"), "{execute}");

    let again = end_run_inner(&state, &begun.run_id).unwrap();
    assert!(
        !again.ended,
        "unknown run reports ended:false, not an error"
    );
    assert!(!again.was_executing);

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn prepare_and_begin_validation() {
    let root = temp_root("validation");
    let (state, store) = temp_state("validation");

    // No active run yet.
    let error = prepare_tool_inner(
        &state,
        "call-1".to_owned(),
        "read_file".to_owned(),
        json!({"path": "a.txt"}),
    )
    .unwrap_err();
    assert!(error.contains("no active run"), "{error}");

    // Begin validation: account, missing root, file-as-root.
    assert!(
        begin_run_inner(
            &state,
            "  ".to_owned(),
            root.display().to_string(),
            AgentMode::Build,
            None,
        )
        .unwrap_err()
        .contains("account")
    );
    let missing = root.join("does-not-exist");
    assert!(
        begin_run_inner(
            &state,
            "acct".to_owned(),
            missing.display().to_string(),
            AgentMode::Build,
            None,
        )
        .unwrap_err()
        .contains("does not exist")
    );
    let file_root = root.join("a-file.txt");
    std::fs::write(&file_root, "x").expect("fixture");
    assert!(
        begin_run_inner(
            &state,
            "acct".to_owned(),
            file_root.display().to_string(),
            AgentMode::Build,
            None,
        )
        .unwrap_err()
        .contains("not a directory")
    );

    begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );

    // Unknown tool and non-object arguments are command errors
    // (PrepareResult carries no error variant).
    let unknown =
        prepare_tool_inner(&state, "call-1".to_owned(), "nope".to_owned(), json!({})).unwrap_err();
    assert!(unknown.contains("unknown tool: nope"), "{unknown}");
    let non_object = prepare_tool_inner(
        &state,
        "call-2".to_owned(),
        "read_file".to_owned(),
        json!(["a.txt"]),
    )
    .unwrap_err();
    assert!(non_object.contains("must be a JSON object"), "{non_object}");

    // A shell ticket without a command prepares as forbidden
    // (guardian refuses the empty command); execution never runs it.
    let prepared =
        prepare_tool_inner(&state, "call-3".to_owned(), "shell".to_owned(), json!({})).unwrap();
    assert_eq!(prepared.requirement, Requirement::Forbidden);
    let result =
        execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Once), None, None).unwrap();
    assert!(!result.ok);
    assert_eq!(result.trace.outcome, ApprovalOutcome::Forbidden);

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn approved_shell_requires_once_and_appends_tool_row() {
    let root = temp_root("approved");
    let (state, store) = temp_state("approved");
    let session = sessions::create_inner(&state, Some("Chat".to_owned())).unwrap();
    let cwd = root.display().to_string();

    // No decision / automatic decision: refused, nothing runs.
    for decision in [None, Some(Decision::Automatic), Some(Decision::Always)] {
        let error =
            execute_approved_shell_inner(&state, &session.id, "touch marker.txt", &cwd, decision)
                .unwrap_err();
        assert!(error.contains("requires decision"), "{error}");
    }
    assert!(!root.join("marker.txt").exists());

    let done = execute_approved_shell_inner(
        &state,
        &session.id,
        "touch marker.txt",
        &cwd,
        Some(Decision::Once),
    )
    .unwrap();
    assert_eq!(done.status, "done");
    assert!(root.join("marker.txt").exists());

    let messages = sessions::messages_inner(&state, &session.id).unwrap();
    let tool = messages
        .iter()
        .find(|m| matches!(m, ProtocolMessage::Tool { .. }))
        .expect("tool row appended");
    let ProtocolMessage::Tool { stat, target, .. } = tool else {
        unreachable!()
    };
    assert_eq!(stat.as_deref(), Some("done"));
    assert_eq!(target, "touch marker.txt");

    // Guardian-forbidden commands never run, even approved once.
    let before = sessions::messages_inner(&state, &session.id).unwrap().len();
    let error =
        execute_approved_shell_inner(&state, &session.id, "rm -rf /", &cwd, Some(Decision::Once))
            .unwrap_err();
    assert!(error.contains("forbids"), "{error}");
    assert_eq!(
        sessions::messages_inner(&state, &session.id).unwrap().len(),
        before,
        "forbidden approved shell appends nothing"
    );

    let missing = execute_approved_shell_inner(
        &state,
        "missing-session",
        "touch x.txt",
        &cwd,
        Some(Decision::Once),
    )
    .unwrap_err();
    assert_eq!(missing, "session not found");

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn catalogue_list_files_and_search_dispatch_in_temp_root() {
    let root = temp_root("catalogue");
    std::fs::write(root.join("hello.txt"), "a needle here\n").expect("fixture");
    std::fs::write(root.join("other.md"), "nothing\n").expect("fixture");
    let (state, store) = temp_state("catalogue");
    begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );

    // list_files: read-kind, automatic, payload is the FileEntry array.
    let prepared = prepare_tool_inner(
        &state,
        "call-list".to_owned(),
        "list_files".to_owned(),
        json!({}),
    )
    .unwrap();
    assert_eq!(prepared.kind, ToolKind::Read);
    assert_eq!(prepared.requirement, Requirement::Automatic);
    let listed = execute_tool_inner(&state, &prepared.ticket_id, None, None, None).unwrap();
    assert!(listed.ok, "{listed:?}");
    let listed_text = listed.output.expect("list output").to_string();
    assert!(listed_text.contains("hello.txt"), "{listed_text}");
    assert!(listed_text.contains("other.md"), "{listed_text}");

    // find_paths: name substring over the tree.
    let prepared = prepare_tool_inner(
        &state,
        "call-find".to_owned(),
        "find_paths".to_owned(),
        json!({"query": "hello"}),
    )
    .unwrap();
    assert_eq!(prepared.kind, ToolKind::Read);
    let found = execute_tool_inner(&state, &prepared.ticket_id, None, None, None).unwrap();
    assert!(found.ok, "{found:?}");
    assert_eq!(
        found.output.expect("find output")["paths"],
        json!(["hello.txt"])
    );

    // search_files: content payload with real accounting.
    let prepared = prepare_tool_inner(
        &state,
        "call-search".to_owned(),
        "search_files".to_owned(),
        json!({"query": "needle"}),
    )
    .unwrap();
    let searched = execute_tool_inner(&state, &prepared.ticket_id, None, None, None).unwrap();
    assert!(searched.ok, "{searched:?}");
    let payload = searched.output.expect("search output");
    assert_eq!(payload["totalMatches"], json!(1));
    assert_eq!(payload["matches"][0]["path"], json!("hello.txt"));

    // read_document + git_status + project_context ride their host inners.
    let prepared = prepare_tool_inner(
        &state,
        "call-doc".to_owned(),
        "read_document".to_owned(),
        json!({"path": "hello.txt"}),
    )
    .unwrap();
    let doc = execute_tool_inner(&state, &prepared.ticket_id, None, None, None).unwrap();
    assert!(doc.ok, "{doc:?}");
    assert_eq!(doc.output.expect("doc")["text"], json!("a needle here\n"));

    let prepared = prepare_tool_inner(
        &state,
        "call-git".to_owned(),
        "git_status".to_owned(),
        json!({}),
    )
    .unwrap();
    assert_eq!(prepared.kind, ToolKind::Read);
    let status = execute_tool_inner(&state, &prepared.ticket_id, None, None, None).unwrap();
    assert!(status.ok, "{status:?}");
    // Temp root is not a repo: honest empty summary, not an error.
    assert_eq!(status.output.expect("status")["isRepo"], json!(false));

    let prepared = prepare_tool_inner(
        &state,
        "call-ctx".to_owned(),
        "project_context".to_owned(),
        json!({}),
    )
    .unwrap();
    let context = execute_tool_inner(&state, &prepared.ticket_id, None, None, None).unwrap();
    assert!(context.ok, "{context:?}");
    assert!(context.output.expect("context")["sources"].is_array());

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn stage_document_journals_and_surfaces_in_changes() {
    let root = temp_root("stage");
    let journal_dir = temp_root("stage-journal");
    let (state, store) = temp_state("stage");
    begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );
    let journal = Some(journal_dir.clone());

    // Primary TS spelling: {path, after}.
    let prepared = prepare_tool_inner(
        &state,
        "call-stage".to_owned(),
        "stage_document".to_owned(),
        json!({"path": "a.ts", "after": "new content"}),
    )
    .unwrap();
    assert_eq!(prepared.kind, ToolKind::Edit);
    assert_eq!(prepared.requirement, Requirement::NeedsApproval);
    assert_eq!(
        prepared.grant_key,
        Some(GrantKeyDto::EditFile {
            path: "a.ts".to_owned()
        })
    );
    let staged =
        execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Once), None, journal.clone())
            .unwrap();
    assert!(staged.ok, "{staged:?}");
    let output = staged.output.expect("staged output");
    assert_eq!(output["outcome"], json!("created"));
    assert_eq!(output["id"], json!("call-stage"));
    assert_eq!(output["path"], json!("a.ts"));
    assert!(output["revision"].is_number());
    assert!(!root.join("a.ts").exists(), "staging must not apply");

    // The same journal surfaces through code_changes (reconciled).
    let changes = crate::agent::files::changes_inner("acct", &root, &journal_dir).unwrap();
    assert_eq!(changes.records.len(), 1);
    assert_eq!(changes.records[0].path, "a.ts");
    assert_eq!(changes.records[0].after.as_deref(), Some("new content"));
    assert_eq!(changes.changes.len(), 1);

    // Re-staging the same path chains onto the pending proposal.
    let prepared = prepare_tool_inner(
        &state,
        "call-stage2".to_owned(),
        "stage_document".to_owned(),
        json!({"path": "a.ts", "after": "newer"}),
    )
    .unwrap();
    let chained =
        execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Once), None, journal.clone())
            .unwrap();
    assert!(chained.ok, "{chained:?}");
    let out2 = chained.output.expect("chained output");
    assert_eq!(out2["outcome"], json!("chained"));
    let changes = crate::agent::files::changes_inner("acct", &root, &journal_dir).unwrap();
    assert_eq!(changes.records[0].after.as_deref(), Some("newer"));

    // Fence rejects: parent escape and absolute-outside paths fail
    // closed (ok:false) and write no journal record.
    for bad in ["../escape.txt", "/etc/hostname", "sub/../../escape.txt"] {
        let prepared = prepare_tool_inner(
            &state,
            "call-bad".to_owned(),
            "stage_document".to_owned(),
            json!({"path": bad, "after": "x"}),
        )
        .unwrap();
        let rejected = execute_tool_inner(
            &state,
            &prepared.ticket_id,
            Some(Decision::Once),
            None,
            journal.clone(),
        )
        .unwrap();
        assert!(!rejected.ok, "path {bad} must be rejected: {rejected:?}");
    }
    let changes = crate::agent::files::changes_inner("acct", &root, &journal_dir).unwrap();
    assert_eq!(changes.records.len(), 1, "rejects must not add records");

    // Unchanged content drops the proposal (nothing staged).
    std::fs::write(root.join("b.txt"), "same").unwrap();
    let prepared = prepare_tool_inner(
        &state,
        "call-same".to_owned(),
        "stage_document".to_owned(),
        json!({"path": "b.txt", "content": "same"}),
    )
    .unwrap();
    let dropped =
        execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Once), None, journal)
            .unwrap();
    assert!(dropped.ok, "{dropped:?}");
    let out3 = dropped.output.expect("dropped output");
    assert_eq!(out3["outcome"], json!("dropped"));
    assert_eq!(out3["id"], Value::Null);
    let changes = crate::agent::files::changes_inner("acct", &root, &journal_dir).unwrap();
    assert_eq!(changes.records.len(), 1);

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&journal_dir);
}

#[test]
fn run_project_command_echo_executes_both_spellings() {
    let root = temp_root("rpc");
    let (state, store) = temp_state("rpc");
    begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );

    // {program, args} spelling.
    let prepared = prepare_tool_inner(
        &state,
        "call-rpc".to_owned(),
        "run_project_command".to_owned(),
        json!({"program": "echo", "args": ["hello-rpc"]}),
    )
    .unwrap();
    assert_eq!(prepared.kind, ToolKind::Check);
    assert_eq!(
        prepared.grant_key,
        Some(GrantKeyDto::CheckProgram {
            program: "echo".to_owned(),
            args_prefix: vec!["hello-rpc".to_owned()],
        })
    );
    let ran = execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Once), None, None).unwrap();
    assert!(ran.ok, "{ran:?}");
    let output = ran.output.expect("rpc output");
    assert!(
        output["stdout"]
            .as_str()
            .expect("stdout")
            .contains("hello-rpc"),
        "{output}"
    );
    assert_eq!(output["code"], json!(0));

    // {command} spelling rides the same shell path.
    let prepared = prepare_tool_inner(
        &state,
        "call-rpc2".to_owned(),
        "run_project_command".to_owned(),
        json!({"command": "echo hello-cmd"}),
    )
    .unwrap();
    assert_eq!(prepared.kind, ToolKind::Check);
    let ran2 = execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Once), None, None).unwrap();
    assert!(ran2.ok, "{ran2:?}");
    assert!(
        ran2.output.expect("stdout payload")["stdout"]
            .as_str()
            .expect("stdout")
            .contains("hello-cmd")
    );

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn always_grant_persists_and_auto_satisfies_later_prepare() {
    let root = temp_root("always");
    std::fs::write(root.join("always-target.txt"), "old\n").expect("fixture");
    let (state, store) = temp_state("always");
    begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );

    let prepared = prepare_tool_inner(
        &state,
        "call-always".to_owned(),
        "edit_file".to_owned(),
        json!({"path": "always-target.txt", "find": "old", "replace": "new"}),
    )
    .unwrap();
    assert_eq!(prepared.requirement, Requirement::NeedsApproval);
    let ran =
        execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Always), None, None).unwrap();
    assert!(ran.ok, "{ran:?}");
    assert_eq!(ran.trace.outcome, ApprovalOutcome::ApproveAndRemember);
    assert_eq!(
        std::fs::read_to_string(root.join("always-target.txt")).expect("edited"),
        "new\n"
    );

    let grants_file = grants_path_for(&store);
    let grants_text = std::fs::read_to_string(&grants_file).expect("grants persisted");
    assert!(grants_text.contains("always-target.txt"), "{grants_text}");

    // Fresh state over the same store reloads the grant: same path
    // prepares automatic (and executes without a decision), a
    // different path still needs approval.
    let state2 = AgentState::with_store_path(store.clone());
    begin(
        &state2,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );
    let prepared2 = prepare_tool_inner(
        &state2,
        "call-granted".to_owned(),
        "edit_file".to_owned(),
        json!({"path": "always-target.txt", "find": "new", "replace": "newer"}),
    )
    .unwrap();
    assert_eq!(prepared2.requirement, Requirement::Automatic);
    assert!(!prepared2.needs_approval);
    let ran2 = execute_tool_inner(&state2, &prepared2.ticket_id, None, None, None).unwrap();
    assert!(ran2.ok, "{ran2:?}");
    assert_eq!(ran2.trace.outcome, ApprovalOutcome::Automatic);
    assert_eq!(
        std::fs::read_to_string(root.join("always-target.txt")).expect("edited again"),
        "newer\n"
    );

    let other = prepare_tool_inner(
        &state2,
        "call-other".to_owned(),
        "edit_file".to_owned(),
        json!({"path": "other-target.txt", "find": "a", "replace": "b"}),
    )
    .unwrap();
    assert_eq!(other.requirement, Requirement::NeedsApproval);
    assert!(other.needs_approval);

    let _ = std::fs::remove_file(&grants_file);
    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn once_decision_never_records_a_grant() {
    let root = temp_root("once");
    std::fs::write(root.join("once-target.txt"), "old\n").expect("fixture");
    let (state, store) = temp_state("once");
    begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );
    let prepared = prepare_tool_inner(
        &state,
        "call-once".to_owned(),
        "edit_file".to_owned(),
        json!({"path": "once-target.txt", "find": "old", "replace": "new"}),
    )
    .unwrap();
    let ran = execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Once), None, None).unwrap();
    assert!(ran.ok, "{ran:?}");
    assert!(
        !grants_path_for(&store).exists(),
        "once must not persist a grant"
    );
    let again = prepare_tool_inner(
        &state,
        "call-once2".to_owned(),
        "edit_file".to_owned(),
        json!({"path": "once-target.txt", "find": "new", "replace": "x"}),
    )
    .unwrap();
    assert_eq!(again.requirement, Requirement::NeedsApproval);

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}
