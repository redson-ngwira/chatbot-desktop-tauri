//! Host git adapters (RP-D host halves): the `GitRunner` impl spawns
//! argv only (never a shell string), summary assembly lives in
//! [`summary`] as <=100-line helpers, and worktree/PR surfaces are
//! thin delegations to `redchats-code-vcs` parsers/plans. No
//! worktree-create registration exists here (P14 gate open).

pub mod checkpoint;
pub mod pull_request;
pub mod summary;
pub mod worktrees;

use super::protocol::{GitActionKind, GitActionRequest, GitActionResult};
use redchats_code_vcs::{CommandSpec, GitAction, GitOutput, GitRunner, VcsError};
use std::path::Path;
use std::process::Command;

/// Production runner: `Command` argv exactly as planned by the
/// crate — program plus args array, cwd set, no shell involved.
#[derive(Debug, Default)]
pub struct HostGitRunner;

impl GitRunner for HostGitRunner {
    fn run(&self, spec: &CommandSpec) -> Result<GitOutput, VcsError> {
        let output = Command::new(&spec.program)
            .args(&spec.args)
            .current_dir(&spec.cwd)
            .output()
            .map_err(|e| VcsError::Runner(format!("cannot run {}: {e}", spec.program)))?;
        Ok(GitOutput {
            success: output.status.success(),
            stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
            stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
        })
    }
}

/// Byte-exact runner for `-z` porcelain/numstat, where lossy text
/// would corrupt verbatim paths the crate fenced on.
pub fn run_bytes(spec: &CommandSpec) -> Result<(bool, Vec<u8>, Vec<u8>), String> {
    let output = Command::new(&spec.program)
        .args(&spec.args)
        .current_dir(&spec.cwd)
        .output()
        .map_err(|e| format!("cannot run {}: {e}", spec.program))?;
    Ok((output.status.success(), output.stdout, output.stderr))
}

/// Run through the trait runner; non-zero exit becomes a named error
/// carrying a bounded stderr snippet (crate `run_checked` shape).
pub fn run_ok(spec: &CommandSpec) -> Result<GitOutput, String> {
    let runner = HostGitRunner;
    let out = runner.run(spec).map_err(|e| e.to_string())?;
    if out.success {
        Ok(out)
    } else {
        Err(format!(
            "git command failed ({} {}): {}",
            spec.program,
            spec.args.join(" "),
            out.stderr.chars().take(512).collect::<String>().trim()
        ))
    }
}

/// Map a wire action request onto the crate action + argv plan.
pub fn action_argv_for(root: &Path, request: &GitActionRequest) -> Result<CommandSpec, String> {
    let action = match request.kind {
        GitActionKind::Stage => GitAction::Stage(request.paths.clone().unwrap_or_default()),
        GitActionKind::Unstage => GitAction::Unstage(request.paths.clone().unwrap_or_default()),
        GitActionKind::Commit => GitAction::Commit(
            request
                .message
                .clone()
                .ok_or_else(|| "commit message is required".to_owned())?,
        ),
        GitActionKind::Diff => GitAction::Diff {
            path: request
                .path
                .clone()
                .ok_or_else(|| "diff path is required".to_owned())?,
            staged: request.staged.unwrap_or(false),
        },
    };
    redchats_code_vcs::action_argv(root, &action).map_err(|e| e.to_string())
}

/// `code_git_action` command (stage/unstage/commit/diff by argv).
#[tauri::command]
pub fn code_git_action(root: String, action: GitActionRequest) -> Result<GitActionResult, String> {
    let root = super::projects::validate_root_dir(Path::new(&root))?;
    let kind = match action.kind {
        GitActionKind::Stage => "stage",
        GitActionKind::Unstage => "unstage",
        GitActionKind::Commit => "commit",
        GitActionKind::Diff => "diff",
    };
    let spec = action_argv_for(&root, &action)?;
    let out = run_ok(&spec)?;
    Ok(GitActionResult {
        kind: kind.to_owned(),
        success: out.success,
        stdout: out.stdout,
        stderr: out.stderr,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn runner_reports_missing_program_without_shell() {
        let spec = CommandSpec {
            program: "redchats-definitely-missing-git".into(),
            args: vec!["status".into()],
            cwd: std::env::temp_dir(),
        };
        assert!(HostGitRunner.run(&spec).is_err());
        assert!(run_bytes(&spec).is_err());
    }

    #[test]
    fn action_plans_use_crate_argv_and_validate() {
        let root = Path::new("/tmp/repo");
        let commit = GitActionRequest {
            kind: GitActionKind::Commit,
            paths: None,
            message: Some("ship it".into()),
            path: None,
            staged: None,
        };
        let spec = action_argv_for(root, &commit).unwrap();
        assert_eq!(spec.program, "git");
        assert!(spec.args.iter().any(|a| a == "-m"));
        let bad = GitActionRequest {
            kind: GitActionKind::Stage,
            paths: Some(vec!["../escape.rs".into()]),
            message: None,
            path: None,
            staged: None,
        };
        assert!(action_argv_for(root, &bad).is_err());
    }
}
