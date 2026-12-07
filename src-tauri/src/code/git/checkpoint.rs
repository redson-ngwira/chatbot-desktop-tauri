//! Checkpoint-commit + publish helpers (RP-U8, x4 F2/F3 host half).
//! A checkpoint commits a run's staged edits on its agent branch
//! through the snapshot-guarded path (branch/head/tree revalidated
//! pre-commit); the exact argv comes from the crate `action_argv`
//! commit plan — never a shell string. Publish data (gate evidence,
//! base SHA, known conflicts) is returned beside the existing compare
//! handoff: client-side only, no token handling, no `gh`.
//!
//! Integration stays serial and human: the apply guard refuses
//! auto-resolution on conflict with zero partial writes. There is
//! deliberately NO client merge queue (x4 non-goal, PLAN F18-T4).

use super::super::protocol::{CheckpointPlanDto, GateEvidenceDto, PrBodyDto};
use redchats_code_vcs::pull_request::validate_branch_name;
use redchats_code_vcs::{CommandSpec, GitAction, action_argv};
use std::path::Path;

/// Snapshot guard triple revalidated pre-commit (x4 F2 shape).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommitSnapshot {
    pub branch: String,
    pub head_sha: String,
    pub tree_sha: String,
}

/// One gate outcome carried beside the checkpoint (RP-U8).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GateEvidence {
    pub name: String,
    pub required: bool,
    pub passed: bool,
    pub detail: Option<String>,
}

impl GateEvidence {
    pub fn to_dto(&self) -> GateEvidenceDto {
        GateEvidenceDto {
            name: self.name.clone(),
            required: self.required,
            passed: self.passed,
            detail: self.detail.clone(),
        }
    }
}

/// Gate verdict: a red *required* gate cannot mark ready (RP-U8
/// acceptance); red optional gates are evidence only.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GateVerdict {
    pub ready: bool,
    pub refusal: Option<String>,
}

pub fn evaluate_gates(gates: &[GateEvidence]) -> GateVerdict {
    match gates.iter().find(|g| g.required && !g.passed) {
        Some(red) => GateVerdict {
            ready: false,
            refusal: Some(format!(
                "required gate {:?} is red; cannot mark ready",
                red.name
            )),
        },
        None => GateVerdict {
            ready: true,
            refusal: None,
        },
    }
}

/// Planned checkpoint: exact commit argv plus gate verdict. The
/// commit itself rides the existing `code_git_action` surface.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CheckpointPlan {
    pub branch: String,
    pub base_sha: String,
    pub head_sha: String,
    pub message: String,
    pub argv: CommandSpec,
    pub gates: Vec<GateEvidence>,
    pub ready: bool,
    pub refusal: Option<String>,
}

impl CheckpointPlan {
    pub fn to_dto(&self) -> CheckpointPlanDto {
        CheckpointPlanDto {
            branch: self.branch.clone(),
            base_sha: self.base_sha.clone(),
            head_sha: self.head_sha.clone(),
            message: self.message.clone(),
            ready: self.ready,
            refusal: self.refusal.clone(),
            gates: self.gates.iter().map(GateEvidence::to_dto).collect(),
        }
    }
}

/// Default checkpoint message when the caller supplies none.
pub fn default_checkpoint_message(branch: &str) -> String {
    format!("checkpoint: {branch}")
}

/// Plan a checkpoint commit: revalidate the snapshot (stale = refuse,
/// nothing planned), fence the branch/message, then take the crate
/// commit argv verbatim. A red required gate still plans the commit
/// (stage-4 commits are the currency) but `ready` stays false.
pub fn plan_checkpoint(
    root: &Path,
    snapshot: &CommitSnapshot,
    current: &CommitSnapshot,
    base_sha: &str,
    message: Option<String>,
    gates: &[GateEvidence],
) -> Result<CheckpointPlan, String> {
    if snapshot != current {
        return Err(format!(
            "checkpoint snapshot stale: planned branch {:?} head {} tree {}, \
             current branch {:?} head {} tree {}",
            snapshot.branch,
            snapshot.head_sha,
            snapshot.tree_sha,
            current.branch,
            current.head_sha,
            current.tree_sha
        ));
    }
    validate_branch_name(&snapshot.branch).map_err(|e| e.to_string())?;
    if base_sha.is_empty()
        || base_sha
            .chars()
            .any(|c| c.is_control() || c.is_whitespace())
    {
        return Err(format!("invalid base sha {base_sha:?}"));
    }
    let message = message.unwrap_or_else(|| default_checkpoint_message(&snapshot.branch));
    if message.trim().is_empty() || message.chars().any(|c| c.is_control() && c != '\n') {
        return Err("checkpoint message must be non-empty and control-free".to_owned());
    }
    let argv = action_argv(root, &GitAction::Commit(message.clone())).map_err(|e| e.to_string())?;
    let verdict = evaluate_gates(gates);
    Ok(CheckpointPlan {
        branch: snapshot.branch.clone(),
        base_sha: base_sha.to_owned(),
        head_sha: snapshot.head_sha.clone(),
        message,
        argv,
        gates: gates.to_vec(),
        ready: verdict.ready,
        refusal: verdict.refusal,
    })
}

/// Build byte-stable PR-body data beside the compare handoff. Title
/// is the summary's first non-empty line (branch when summary empty).
pub fn build_pr_body(
    summary: &str,
    branch: &str,
    base_sha: &str,
    gates: &[GateEvidence],
    known_conflicts: &[String],
) -> PrBodyDto {
    let title = summary
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or(branch)
        .to_owned();
    let gate_lines: Vec<String> = gates
        .iter()
        .map(|g| {
            let mark = if g.passed { "[x]" } else { "[ ]" };
            let required = if g.required { " (required)" } else { "" };
            let detail = match &g.detail {
                Some(d) => format!(": {d}"),
                None => String::new(),
            };
            format!("- {mark} {}{required}{detail}", g.name)
        })
        .collect();
    let conflict_lines: Vec<String> = if known_conflicts.is_empty() {
        vec!["- none".to_owned()]
    } else {
        known_conflicts.iter().map(|c| format!("- {c}")).collect()
    };
    let body = format!(
        "## Summary\n{summary}\n\n## Base\n{base_sha}\n\n## Gates\n{}\n\n## Known conflicts\n{}",
        gate_lines.join("\n"),
        conflict_lines.join("\n")
    );
    PrBodyDto {
        title,
        body,
        branch: branch.to_owned(),
        base_sha: base_sha.to_owned(),
    }
}

/// Serial-integration guard (x4 F3): a conflicting apply is refused
/// for human resolution — the planner performs zero writes, so a
/// refused apply can never leave partial writes behind.
pub fn guard_serial_apply(known_conflicts: &[String]) -> Result<(), String> {
    if known_conflicts.is_empty() {
        Ok(())
    } else {
        Err(format!(
            "serial apply refused: {} conflict(s) need human resolution: {}",
            known_conflicts.len(),
            known_conflicts.join(", ")
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gate(name: &str, required: bool, passed: bool) -> GateEvidence {
        GateEvidence {
            name: name.into(),
            required,
            passed,
            detail: None,
        }
    }

    fn snap() -> CommitSnapshot {
        CommitSnapshot {
            branch: "redchats/run-1".into(),
            head_sha: "abc123".into(),
            tree_sha: "def456".into(),
        }
    }

    #[test]
    fn stale_snapshot_refuses_and_current_plans_exact_argv() {
        let root = Path::new("/tmp/repo");
        let mut stale = snap();
        stale.head_sha = "old999".into();
        let err = plan_checkpoint(root, &stale, &snap(), "base0", None, &[]).unwrap_err();
        assert!(err.contains("snapshot stale"), "{err}");

        let plan = plan_checkpoint(root, &snap(), &snap(), "base0", None, &[]).unwrap();
        assert_eq!(plan.message, "checkpoint: redchats/run-1");
        assert_eq!(plan.argv.program, "git");
        assert!(plan.argv.args.iter().any(|a| a == "commit"));
        assert!(
            plan.argv
                .args
                .iter()
                .any(|a| a == "checkpoint: redchats/run-1")
        );
        assert!(plan.ready, "no gates -> ready");
        let dto = plan.to_dto();
        assert_eq!(dto.base_sha, "base0");
        assert_eq!(dto.head_sha, "abc123");
    }

    #[test]
    fn red_required_gate_cannot_mark_ready() {
        let root = Path::new("/tmp/repo");
        let gates = vec![gate("cargo test", true, false)];
        let plan = plan_checkpoint(root, &snap(), &snap(), "base0", None, &gates).unwrap();
        assert!(!plan.ready);
        assert!(
            plan.refusal
                .as_deref()
                .is_some_and(|r| r.contains("cargo test") && r.contains("cannot mark ready")),
            "{:?}",
            plan.refusal
        );
        let ok = vec![gate("cargo test", true, true), gate("clippy", false, false)];
        let plan = plan_checkpoint(root, &snap(), &snap(), "base0", None, &ok).unwrap();
        assert!(plan.ready, "red optional gate is evidence only");
    }

    #[test]
    fn pr_body_is_byte_stable_and_serial_apply_refuses_conflicts() {
        let gates = vec![
            gate("cargo test", true, true),
            GateEvidence {
                name: "clippy".into(),
                required: false,
                passed: false,
                detail: Some("1 warning".into()),
            },
        ];
        let body = build_pr_body(
            "Add run registry",
            "redchats/run-1",
            "base0",
            &gates,
            &["src/a.rs".into()],
        );
        assert_eq!(body.title, "Add run registry");
        let expected = "## Summary\nAdd run registry\n\n## Base\nbase0\n\n\
            ## Gates\n- [x] cargo test (required)\n- [ ] clippy: 1 warning\n\n\
            ## Known conflicts\n- src/a.rs";
        assert_eq!(body.body, expected);
        let clean = build_pr_body("", "redchats/run-1", "base0", &[], &[]);
        assert_eq!(clean.title, "redchats/run-1");
        assert!(clean.body.ends_with("- none"), "{}", clean.body);

        assert!(guard_serial_apply(&[]).is_ok());
        let refused = guard_serial_apply(&["src/a.rs".into(), "src/b.rs".into()]).unwrap_err();
        assert!(refused.contains("serial apply refused"), "{refused}");
        assert!(refused.contains("2 conflict(s)"), "{refused}");
    }
}
