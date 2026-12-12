//! Host-side approval seam over the real policy crates.
//!
//! This module owns no policy of its own: the mode × permissions ×
//! kind matrix is `redchats_code_core::policy::requirement`, mode
//! bundles are `preset_bundle`, verdicts are `approval_outcome`, and
//! the shell refinement is the shared default `Guardian` reached via
//! `tickets::{guardian_default, check_command}` — exactly the calls
//! `tickets::requirement_for` made before delegating here. Kind
//! partitioning is `tools::kind_for`. `tickets` still owns ticket
//! minting, grant-key computation/matching against persisted Always
//! grants, and execution; callers pass `granted = true` here only
//! when a recorded grant already matched (the same downgrade
//! `tickets::prepare_tool_inner` applies at prepare time).

use serde_json::Value;
use tauri::State;

use redchats_agent_core::guardian::GuardianDecision;
use redchats_protocol::PendingApproval;
use redchats_code_core::policy::{
    AgentMode, ApprovalOutcome, Decision, Permissions, Preset, Requirement, ToolKind,
    approval_outcome, preset_bundle, requirement as policy_requirement,
};

use super::tickets::{check_command, guardian_default};
use super::tools;

/// Host verdict for one prospective tool call, in plain words over
/// the core [`Requirement`]: `Allow` ↔ automatic (or satisfied by a
/// matching Always grant), `NeedsApproval` ↔ needs-approval,
/// `Refuse` ↔ forbidden.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ApprovalVerdict {
    Allow,
    NeedsApproval,
    Refuse,
}

/// Named preset for a run mode (`Ask`/`Plan`/`Build`).
pub fn preset_for_mode(mode: AgentMode) -> Preset {
    match mode {
        AgentMode::Ask => Preset::Ask,
        AgentMode::Plan => Preset::Plan,
        AgentMode::Build => Preset::Build,
    }
}

/// The stored `(mode, permissions)` bundle for `mode`'s preset.
pub fn bundle_for_mode(mode: AgentMode) -> (AgentMode, Permissions) {
    preset_bundle(preset_for_mode(mode)).unwrap_or((mode, Permissions::default()))
}

/// Permissions for a run: the caller's explicit toggles when given,
/// else the mode preset's bundle (mirrors `tickets::begin_run_inner`).
pub fn permissions_for_mode(mode: AgentMode, explicit: Option<Permissions>) -> Permissions {
    explicit.unwrap_or_else(|| bundle_for_mode(mode).1)
}

/// Core matrix, guardian-refined for `shell`/`run_project_command`:
/// a core-`Forbidden` base stays forbidden; otherwise the default
/// guardian's verdict on the command words decides. This is the
/// body `tickets::requirement_for` delegates to.
pub fn requirement_for(
    mode: AgentMode,
    permissions: Permissions,
    tool: &str,
    kind: ToolKind,
    args: &Value,
) -> Requirement {
    let base = policy_requirement(mode, permissions, kind);
    if !matches!(tool, "shell" | "run_project_command") || base == Requirement::Forbidden {
        return base;
    }
    let command = check_command(args).unwrap_or_default();
    match guardian_default().decide(&command) {
        GuardianDecision::Allow => Requirement::Automatic,
        GuardianDecision::NeedsApproval => Requirement::NeedsApproval,
        GuardianDecision::Forbidden => Requirement::Forbidden,
    }
}

/// Decide one prospective call: kind from `tools::kind_for`, then
/// [`requirement_for`]; a needs-approval requirement with a matching
/// Always grant (`granted`) is allowed, mirroring prepare-time
/// downgrade. `Forbidden` is never downgraded.
pub fn decide(
    mode: AgentMode,
    permissions: Permissions,
    tool: &str,
    args: &Value,
    granted: bool,
) -> ApprovalVerdict {
    let requirement = requirement_for(mode, permissions, tool, tools::kind_for(tool), args);
    match requirement {
        Requirement::Automatic => ApprovalVerdict::Allow,
        Requirement::Forbidden => ApprovalVerdict::Refuse,
        Requirement::NeedsApproval if granted => ApprovalVerdict::Allow,
        Requirement::NeedsApproval => ApprovalVerdict::NeedsApproval,
    }
}

/// The pending approval recorded for `session_id`, if any: the DTO
/// the turn loop persisted when it ended `needs_approval` (see
/// `turns`), recovered field-for-field. The stored record keeps the
/// exact `args_json` for execution; the wire DTO instead carries
/// `prompt` + `detail` (the command when the call is shell-shaped,
/// else the raw args) — the same derivation `turns` applies when it
/// surfaces the pending approval, so a refetch after a reload shows
/// the user the same prompt it saw live.
pub fn pending_approval_inner(
    state: &super::state::AgentState,
    session_id: &str,
) -> Result<Option<PendingApproval>, String> {
    if session_id.trim().is_empty() {
        return Err("sessionId is required".to_owned());
    }
    let record = state
        .lock_pending_approvals()?
        .get(session_id)
        .map(|record| {
            (
                record.call_id.clone(),
                record.tool.clone(),
                record.kind.clone(),
                record.args_json.clone(),
                record.command.clone(),
            )
        });
    Ok(record.map(|(call_id, tool, kind, args_json, command)| PendingApproval {
        call_id,
        detail: command.unwrap_or(args_json),
        tool: tool.clone(),
        kind,
        prompt: format!("Run {tool}?"),
    }))
}

/// `agent_pending_approval`: the pending approval persisted for a
/// session, or `None` when the session has none (never invented).
#[tauri::command]
pub fn agent_pending_approval(
    state: State<'_, super::state::AgentState>,
    session_id: String,
) -> Result<Option<PendingApproval>, String> {
    pending_approval_inner(state.inner(), &session_id)
}

/// `agent_clear_pending_approval`: drop one session's stored pending
/// approval after the user rejects it in the approval card. The turn
/// loop already cleared it implicitly on its next completed turn;
/// this makes rejection an explicit host fact instead of frontend
/// memory. Validation only over the stored record: exact detail
/// match (`command`, else raw args) and non-empty call id when
/// provided — a stale card cannot clear a newer approval.
pub(crate) fn clear_pending_approval_inner(
    state: &super::state::AgentState,
    session_id: &str,
    call_id: &str,
    detail: &str,
) -> Result<(), String> {
    let mut pending = state.lock_pending_approvals()?;
    let Some(record) = pending.get(session_id) else {
        return Ok(());
    };
    if record.continuation.is_some() {
        return Err("Use the Agent approval decision to continue this turn.".to_owned());
    }
    if !call_id.is_empty() && record.call_id != call_id {
        return Ok(());
    }
    let stored_detail = record
        .command
        .as_deref()
        .unwrap_or(record.args_json.as_str());
    if stored_detail != detail {
        return Ok(());
    }
    pending.remove(session_id);
    drop(pending);
    state.persist_pending_approvals();
    Ok(())
}

/// `agent_clear_pending_approval` command (`state` is Tauri-managed).
#[tauri::command]
pub fn agent_clear_pending_approval(
    state: State<'_, super::state::AgentState>,
    session_id: String,
    call_id: String,
    detail: String,
) -> Result<(), String> {
    clear_pending_approval_inner(state.inner(), &session_id, &call_id, &detail)
}

/// Core approval verdict for an already-minted requirement
/// (`approval_outcome` verbatim, fail-closed).
pub fn outcome(
    requirement: Requirement,
    decision: Option<Decision>,
    granted: bool,
) -> ApprovalOutcome {
    approval_outcome(requirement, decision, granted)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const ON: Permissions = Permissions::new(true, true);
    const OFF: Permissions = Permissions::new(false, false);

    #[test]
    fn mode_presets_and_bundles() {
        assert_eq!(preset_for_mode(AgentMode::Ask), Preset::Ask);
        assert_eq!(preset_for_mode(AgentMode::Plan), Preset::Plan);
        assert_eq!(preset_for_mode(AgentMode::Build), Preset::Build);
        assert_eq!(bundle_for_mode(AgentMode::Ask), (AgentMode::Ask, OFF));
        assert_eq!(bundle_for_mode(AgentMode::Plan), (AgentMode::Plan, OFF));
        assert_eq!(bundle_for_mode(AgentMode::Build), (AgentMode::Build, ON));
        assert_eq!(permissions_for_mode(AgentMode::Build, None), ON);
        assert_eq!(permissions_for_mode(AgentMode::Ask, None), OFF);
        assert_eq!(
            permissions_for_mode(AgentMode::Ask, Some(ON)),
            ON,
            "explicit toggles win over the preset"
        );
    }

    #[test]
    fn decide_per_mode() {
        let edit = json!({"path": "src/a.rs"});
        let read = json!({"path": "src/a.rs"});
        // Reads are automatic in every mode.
        for mode in [AgentMode::Ask, AgentMode::Plan, AgentMode::Build] {
            assert_eq!(
                decide(mode, ON, "read_file", &read, false),
                ApprovalVerdict::Allow,
                "{mode:?} read"
            );
        }
        // Ask/Plan forbid edits even with toggles on.
        for mode in [AgentMode::Ask, AgentMode::Plan] {
            assert_eq!(
                decide(mode, ON, "edit_file", &edit, false),
                ApprovalVerdict::Refuse,
                "{mode:?} edit"
            );
        }
        // Build: toggled-on edit needs approval; grant satisfies it;
        // toggled-off edit is refused and a grant never downgrades it.
        assert_eq!(
            decide(AgentMode::Build, ON, "edit_file", &edit, false),
            ApprovalVerdict::NeedsApproval
        );
        assert_eq!(
            decide(AgentMode::Build, ON, "edit_file", &edit, true),
            ApprovalVerdict::Allow
        );
        assert_eq!(
            decide(AgentMode::Build, OFF, "edit_file", &edit, true),
            ApprovalVerdict::Refuse
        );
    }

    #[test]
    fn decide_refines_shell_through_guardian() {
        let allow = json!({"command": "echo hello"});
        let forbidden = json!({"command": "rm -rf /"});
        assert_eq!(
            decide(AgentMode::Build, ON, "shell", &allow, false),
            ApprovalVerdict::Allow
        );
        assert_eq!(
            decide(AgentMode::Build, ON, "shell", &forbidden, false),
            ApprovalVerdict::Refuse
        );
        // A core-forbidden base (toggles off) stays refused even for
        // a guardian-allowed command.
        assert_eq!(
            decide(AgentMode::Build, OFF, "shell", &allow, false),
            ApprovalVerdict::Refuse
        );
    }

    #[test]
    fn pending_approval_inner_recovers_stored_record_dto() {
        use super::super::state::{AgentState, PendingApprovalRecord};
        let state = AgentState::with_store_path(std::env::temp_dir().join(format!(
            "redchats-agent-pending-{}-{}.json",
            std::process::id(),
            "dto-test"
        )));
        assert_eq!(pending_approval_inner(&state, "s1").unwrap(), None);
        state.lock_pending_approvals().unwrap().insert(
            "s1".into(),
            PendingApprovalRecord {
                session_id: "s1".into(),
                call_id: "pending-approval-7".into(),
                tool: "shell".into(),
                kind: "check".into(),
                args_json: r#"{"command":"touch marker.txt"}"#.into(),
                command: Some("touch marker.txt".into()),
                continuation: None,
            },
        );
        let got = pending_approval_inner(&state, "s1").unwrap().expect("stored");
        assert_eq!(got.call_id, "pending-approval-7");
        assert_eq!(got.tool, "shell");
        assert_eq!(got.kind, "check");
        assert_eq!(got.prompt, "Run shell?");
        assert_eq!(got.detail, "touch marker.txt");
        let json = serde_json::to_string(&got).unwrap();
        assert!(json.contains(r#""callId":"pending-approval-7""#), "{json}");
        assert!(pending_approval_inner(&state, "").is_err());
    }

    #[test]
    fn clear_pending_approval_requires_exact_stored_detail() {
        use super::super::state::{AgentState, PendingApprovalRecord};
        let state = AgentState::with_store_path(std::env::temp_dir().join(format!(
            "redchats-agent-pending-{}-{}.json",
            std::process::id(),
            "clear-test"
        )));
        state.lock_pending_approvals().unwrap().insert(
            "s1".into(),
            PendingApprovalRecord {
                session_id: "s1".into(),
                call_id: "pending-approval-9".into(),
                tool: "shell".into(),
                kind: "check".into(),
                args_json: r#"{"command":"touch keep.txt"}"#.into(),
                command: Some("touch keep.txt".into()),
                continuation: None,
            },
        );
        clear_pending_approval_inner(&state, "s1", "pending-approval-9", "touch other.txt")
            .unwrap();
        assert!(pending_approval_inner(&state, "s1").unwrap().is_some());
        clear_pending_approval_inner(&state, "s1", "pending-approval-9", "touch keep.txt")
            .unwrap();
        assert!(pending_approval_inner(&state, "s1").unwrap().is_none());
        let _ = std::fs::remove_file(state.store_path().unwrap());
    }

    #[test]
    fn outcome_delegates_to_core_matrix() {
        use redchats_code_core::policy::ApprovalOutcome as Out;
        assert_eq!(
            outcome(Requirement::NeedsApproval, None, false),
            Out::Declined
        );
        assert_eq!(
            outcome(Requirement::NeedsApproval, Some(Decision::Once), false),
            Out::ApprovedOnce
        );
        assert_eq!(
            outcome(Requirement::Forbidden, Some(Decision::Once), true),
            Out::Forbidden
        );
        assert_eq!(
            outcome(Requirement::Automatic, None, false),
            Out::Automatic
        );
    }
}
