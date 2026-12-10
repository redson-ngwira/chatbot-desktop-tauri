//! Worktree list/switch/create contracts; `worktree list --porcelain`
//! parsing. Create = P14-conditional RP-D7, crate-side only.

use crate::git::CommandSpec;
use crate::pull_request::{parse_head_sha, validate_branch_name};
use crate::{VcsError, parse_err};
use redchats_code_core::excluded::is_excluded_name;
use redchats_code_core::paths::MAX_PATH_BYTES;
use serde::{Deserialize, Serialize};
use std::ffi::OsStr;
use std::path::{Component, Path, PathBuf};

/// One porcelain block; `branch` short; locked/prunable = reason text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeInfo {
    pub path: String,
    pub head_sha: Option<String>,
    pub branch: Option<String>,
    pub detached: bool,
    pub bare: bool,
    pub locked: Option<String>,
    pub prunable: Option<String>,
}

fn unquote(value: &str) -> Result<String, VcsError> {
    if !value.starts_with('"') {
        return Ok(value.to_owned());
    }
    let bytes = value.as_bytes();
    if bytes.len() < 2 || bytes[bytes.len() - 1] != b'"' {
        return Err(parse_err("worktree path", "unterminated quote"));
    }
    let (mut out, mut i) = (Vec::new(), 1); // skip opening quote
    while i + 1 < bytes.len() {
        if bytes[i] != b'\\' {
            out.push(bytes[i]);
            i += 1;
            continue;
        }
        let (c, used) = match bytes[i + 1] {
            b'n' => (b'\n', 2),
            b't' => (b'\t', 2),
            b'\\' => (b'\\', 2),
            b'"' => (b'"', 2),
            b'0'..=b'7' => {
                let ds = &bytes[i + 1..];
                let n = ds
                    .iter()
                    .take(3)
                    .take_while(|b| (b'0'..=b'7').contains(b))
                    .count();
                let val = ds[..n].iter().fold(0u32, |a, b| a * 8 + (b - b'0') as u32);
                (val as u8, 1 + n)
            }
            _ => return Err(parse_err("worktree path", "bad escape")),
        };
        out.push(c);
        i += used;
    }
    String::from_utf8(out).map_err(|_| parse_err("worktree path", "not valid UTF-8"))
}

/// Parse `worktree list --porcelain` output; unknown fields rejected.
pub fn parse_worktree_list(output: &str) -> Result<Vec<WorktreeInfo>, VcsError> {
    let mut out = Vec::new();
    for block in output.split("\n\n") {
        if block.trim().is_empty() {
            continue;
        }
        let bad = |m: &str| parse_err("git worktree list", m.to_owned());
        let mut cur: Option<WorktreeInfo> = None;
        for line in block.lines() {
            if let Some(v) = line.strip_prefix("worktree ") {
                if cur.is_some() {
                    return Err(bad("duplicate worktree line"));
                }
                cur = Some(WorktreeInfo {
                    path: unquote(v)?,
                    head_sha: None,
                    branch: None,
                    detached: false,
                    bare: false,
                    locked: None,
                    prunable: None,
                });
            } else if let Some(w) = cur.as_mut() {
                if let Some(v) = line.strip_prefix("HEAD ") {
                    w.head_sha = Some(parse_head_sha(v).map_err(|_| bad("bad HEAD sha"))?);
                } else if let Some(v) = line.strip_prefix("branch ") {
                    let name = v.strip_prefix("refs/heads/").unwrap_or(v);
                    validate_branch_name(name)?;
                    w.branch = Some(name.to_owned());
                } else if line == "detached" {
                    w.detached = true;
                } else if line == "bare" {
                    w.bare = true;
                } else if let Some(v) = line.strip_prefix("locked") {
                    w.locked = Some(unquote(v.strip_prefix(' ').unwrap_or(""))?);
                } else if let Some(v) = line.strip_prefix("prunable") {
                    w.prunable = Some(unquote(v.strip_prefix(' ').unwrap_or(""))?);
                } else {
                    return Err(bad(&format!("unknown field {line:?}")));
                }
            } else {
                return Err(bad("field before worktree line"));
            }
        }
        out.push(cur.ok_or_else(|| bad("block missing worktree line"))?);
    }
    Ok(out)
}

/// Lexical normalization for equality only (`.` collapsed, `..` kept).
fn normalize(path: &Path) -> PathBuf {
    path.components()
        .filter(|c| !matches!(c, Component::CurDir))
        .collect()
}
fn position_of(entries: &[WorktreeInfo], path: &Path) -> Option<usize> {
    let wanted = normalize(path);
    entries
        .iter()
        .position(|e| normalize(Path::new(&e.path)) == wanted)
}

/// Guarded switch (R-09); returns the listed target path.
pub fn guard_switch(
    entries: &[WorktreeInfo],
    target: &str,
    current: &Path,
    run_busy: bool,
    editor_dirty: bool,
    target_dirty: bool,
) -> Result<String, VcsError> {
    let at = position_of(entries, Path::new(target))
        .ok_or_else(|| VcsError::UnknownWorktree(target.to_owned()))?;
    let hit = &entries[at];
    if normalize(Path::new(&hit.path)) == normalize(current) {
        return Err(VcsError::AlreadyCurrent(hit.path.clone()));
    }
    if run_busy {
        return Err(VcsError::RunBusy(hit.path.clone()));
    }
    if editor_dirty {
        return Err(VcsError::EditorDirty(hit.path.clone()));
    }
    if target_dirty {
        return Err(VcsError::WorktreeDirty(hit.path.clone()));
    }
    if hit.prunable.is_some() {
        return Err(VcsError::PrunableWorktree(hit.path.clone()));
    }
    if hit.bare {
        return Err(VcsError::BareWorktree(hit.path.clone()));
    }
    Ok(hit.path.clone())
}

/// `git -C <root> worktree list --porcelain`
pub fn worktree_list_argv(root: &Path) -> CommandSpec {
    let r = root.to_string_lossy();
    let args: Vec<String> = ["-C", &r, "worktree", "list", "--porcelain"]
        .iter()
        .map(|s| s.to_string())
        .collect();
    CommandSpec::git(root, args)
}

/// P14-conditional command name (RP-D7, gate open): crate-side only.
pub const WORKTREE_CREATE_COMMAND: &str = "code_worktree_create";

/// P14 args verbatim: `{root, name, branch, baseRef}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorktreeCreateRequest {
    pub root: String,
    pub name: String,
    pub branch: String,
    pub base_ref: String,
}

/// P14 result verbatim: `{path, branch}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeCreateResult {
    pub path: String,
    pub branch: String,
}

/// Planned creation: result plus exact argv (never a shell string).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorktreeCreatePlan {
    pub result: WorktreeCreateResult,
    pub argv: CommandSpec,
}

/// Fenced name: one slug segment (`.`,`_`,`-` allowed), not excluded.
pub fn validate_worktree_name(name: &str) -> Result<(), VcsError> {
    if name.is_empty()
        || name.len() > MAX_PATH_BYTES
        || name.starts_with(['-', '.'])
        || is_excluded_name(OsStr::new(name))
        || !name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
    {
        return Err(VcsError::InvalidName(name.to_owned()));
    }
    Ok(())
}

/// Fenced base ref: `HEAD`, hex sha (7..=64), or valid branch name.
pub fn validate_base_ref(reference: &str) -> Result<(), VcsError> {
    let bad = || VcsError::InvalidRef(reference.to_owned());
    if reference.is_empty()
        || reference.starts_with('-')
        || reference.contains("..")
        || reference.contains("@{")
        || reference
            .chars()
            .any(|c| c.is_control() || c.is_whitespace() || "~^:?*[\\".contains(c))
    {
        return Err(bad());
    }
    let is_sha =
        (7..=64).contains(&reference.len()) && reference.chars().all(|c| c.is_ascii_hexdigit());
    if reference == "HEAD" || is_sha {
        return Ok(());
    }
    validate_branch_name(reference).map_err(|_| bad())
}

/// Plan guarded creation: fences, dirty, cap, existing branch/path.
pub fn plan_create(
    request: &WorktreeCreateRequest,
    candidate: &Path,
    existing: &[WorktreeInfo],
    source_dirty: bool,
    per_repo_cap: usize,
) -> Result<WorktreeCreatePlan, VcsError> {
    let root = Path::new(&request.root);
    if !root.is_absolute()
        || request.root.len() > MAX_PATH_BYTES
        || request.root.chars().any(|c| c.is_control())
    {
        return Err(VcsError::InvalidPath(request.root.clone(), "bad root"));
    }
    validate_worktree_name(&request.name)?;
    validate_branch_name(&request.branch)?;
    validate_base_ref(&request.base_ref)?;
    let path = candidate.to_string_lossy().into_owned();
    if !candidate.is_absolute()
        || candidate
            .file_name()
            .is_none_or(|n| n != request.name.as_str())
        || candidate.starts_with(root)
        || candidate.to_string_lossy().chars().any(|c| c.is_control())
    {
        return Err(VcsError::InvalidPath(path.clone(), "bad candidate"));
    }
    if source_dirty {
        return Err(VcsError::DirtyWorkspace(request.root.clone()));
    }
    if existing.len() >= per_repo_cap {
        return Err(VcsError::CapExceeded(existing.len(), per_repo_cap));
    }
    if existing
        .iter()
        .any(|e| e.branch.as_deref() == Some(request.branch.as_str()))
    {
        return Err(VcsError::ExistingBranch(request.branch.clone()));
    }
    if position_of(existing, candidate).is_some() {
        return Err(VcsError::ExistingWorktree(path.clone()));
    }
    let r = request.root.clone();
    let args: Vec<String> = [
        "-C",
        r.as_str(),
        "worktree",
        "add",
        "-b",
        request.branch.as_str(),
        path.as_str(),
        request.base_ref.as_str(),
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    Ok(WorktreeCreatePlan {
        result: WorktreeCreateResult {
            path,
            branch: request.branch.clone(),
        },
        argv: CommandSpec::git(root, args),
    })
}
