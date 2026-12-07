//! Permission decisions over the pure `code-core` policy table
//! (RP-H1/H2/H3/H6). Grants are key-scoped only: an exact checked
//! relative path for edits, a catalog-resolved program + full argv
//! prefix for checks. There is no directory-wide grant by
//! construction. Capability facts never grant anything (RP-H6).

use super::super::checks::programs::PlannedCommand;
use super::super::protocol::GrantKeyDto;
use redchats_code_core::policy::{
    AgentMode, ApprovalOutcome, Decision, GrantKey, Permissions, Requirement, ToolKind,
    approval_outcome, requirement,
};
use std::path::Path;

/// Requirement for one call from mode x toggles x kind (full matrix
/// lives in `code-core`; this adapter only names the tool kind).
pub fn requirement_for(mode: AgentMode, permissions: Permissions, kind: ToolKind) -> Requirement {
    requirement(mode, permissions, kind)
}

/// True iff any standing Always grant covers this exact call.
pub fn is_granted(grants: &[GrantKey], key: Option<&GrantKey>) -> bool {
    let Some(key) = key else { return false };
    grants.iter().any(|g| g == key)
}

/// Decided outcome for a ticket at execute time. Fail-closed: a
/// missing or `Automatic` decision on a needs-approval call declines
/// (RP-H2/H4); standing grants satisfy only preset-level approval.
pub fn decide(req: Requirement, decision: Option<Decision>, granted: bool) -> ApprovalOutcome {
    approval_outcome(req, decision, granted)
}

/// Edit grant key for exactly `relative` (already fenced via
/// `code-core::resolve` by the caller at prepare time).
pub fn edit_grant_key(relative: &Path) -> GrantKey {
    GrantKey::edit_file(relative.to_path_buf())
}

/// Check grant key: resolved program + the full planned argv as the
/// prefix, so any different argv is a different grant (RP-H3).
pub fn check_grant_key(planned: &PlannedCommand) -> GrantKey {
    planned.grant_key()
}

/// Wire descriptor for a grant key (protocol mirror).
pub fn grant_key_dto(key: &GrantKey) -> GrantKeyDto {
    match key {
        GrantKey::EditFile { path } => GrantKeyDto::EditFile {
            path: path.to_string_lossy().into_owned(),
        },
        GrantKey::CheckProgram {
            program,
            args_prefix,
        } => GrantKeyDto::CheckProgram {
            program: program.to_string_lossy().into_owned(),
            args_prefix: args_prefix.clone(),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_code_core::policy::Requirement as Req;

    #[test]
    fn needs_approval_refuses_automatic_and_missing_decisions() {
        assert_eq!(
            decide(Req::NeedsApproval, Some(Decision::Automatic), false),
            ApprovalOutcome::Declined
        );
        assert_eq!(
            decide(Req::NeedsApproval, None, false),
            ApprovalOutcome::Declined
        );
        assert_eq!(
            decide(Req::NeedsApproval, Some(Decision::Once), false),
            ApprovalOutcome::ApprovedOnce
        );
        assert_eq!(
            decide(Req::NeedsApproval, None, true),
            ApprovalOutcome::GrantedByAlways
        );
        assert_eq!(
            decide(Req::Forbidden, Some(Decision::Always), true),
            ApprovalOutcome::Forbidden
        );
        assert_eq!(
            decide(Req::Automatic, None, false),
            ApprovalOutcome::Automatic
        );
    }

    #[test]
    fn grants_are_exact_and_never_directory_wide() {
        let edit = edit_grant_key(Path::new("src"));
        assert!(is_granted(std::slice::from_ref(&edit), Some(&edit)));
        let other = edit_grant_key(Path::new("src/a.rs"));
        assert!(
            !is_granted(&[edit], Some(&other)),
            "a.rs is not covered by src"
        );
        let dto = grant_key_dto(&other);
        assert!(matches!(dto, GrantKeyDto::EditFile { .. }));
    }
}
