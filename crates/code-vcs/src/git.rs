//! Pure git parsers + argv builders (RP-D3), stable `-z` plumbing only
//! so paths stay verbatim; argv-only execution, never a shell string.

use crate::{VcsError, parse_err};
use redchats_code_core::paths::MAX_PATH_BYTES;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// Program + argv + cwd. Hosts spawn it exactly; no shell is involved.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommandSpec {
    pub program: String,
    pub args: Vec<String>,
    pub cwd: PathBuf,
}
impl CommandSpec {
    pub fn git(cwd: impl Into<PathBuf>, args: Vec<String>) -> Self {
        Self {
            program: "git".into(),
            args,
            cwd: cwd.into(),
        }
    }
}

/// Output of one [`GitRunner::run`] call.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GitOutput {
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
}

/// Runs a [`CommandSpec`] without a shell (generics, RP-A10; no `dyn`).
pub trait GitRunner {
    fn run(&self, spec: &CommandSpec) -> Result<GitOutput, VcsError>;
}

/// Run `spec`; a non-zero exit becomes a bounded `CommandFailed`.
pub fn run_checked<R: GitRunner>(runner: &R, spec: &CommandSpec) -> Result<GitOutput, VcsError> {
    let out = runner.run(spec)?;
    if out.success {
        return Ok(out);
    }
    Err(VcsError::CommandFailed {
        program: spec.program.clone(),
        args: spec.args.clone(),
        stderr: out.stderr.chars().take(512).collect(),
    })
}

fn kind_of(index: char, worktree: char) -> &'static str {
    match (index, worktree) {
        ('?', _) | (_, '?') => "untracked",
        ('!', _) => "ignored",
        ('U', _) | (_, 'U') | ('A', 'A') | ('D', 'D') => "conflicted",
        ('R', _) | (_, 'R') => "renamed",
        ('C', _) | (_, 'C') => "copied",
        ('A', _) | (_, 'A') => "added",
        ('D', _) | (_, 'D') => "deleted",
        ('T', _) | (_, 'T') => "typeChanged",
        ('M', _) | (_, 'M') => "modified",
        _ => "unmodified",
    }
}

/// One status row; literal XY chars. Host merges numstat by `path`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitFileChange {
    pub path: String,
    pub orig_path: Option<String>,
    pub index: char,
    pub worktree: char,
    pub kind: String,
    pub added: Option<u64>,
    pub deleted: Option<u64>,
}

/// `-z` path: verbatim pass; empty/absolute/drive/backslash/control/
/// `.`/`..`/>[`MAX_PATH_BYTES`] rejected. Never unquoted.
pub fn validate_repo_relative_path(path: &str) -> Result<(), VcsError> {
    let reason = if path.is_empty() {
        Some("path is empty")
    } else if path.len() > MAX_PATH_BYTES {
        Some("path exceeds 1024 bytes")
    } else if path.starts_with(['/', '\\']) || path.as_bytes().get(1) == Some(&b':') {
        Some("path must be relative")
    } else if path.contains('\\') || path.chars().any(|c| c.is_control()) {
        Some("path contains a banned character")
    } else if path
        .split('/')
        .any(|c| c.is_empty() || c == "." || c == "..")
    {
        Some("path has an empty, '.' or '..' component")
    } else {
        None
    };
    match reason {
        Some(r) => Err(VcsError::InvalidPath(path.to_owned(), r)),
        None => Ok(()),
    }
}

fn strict(bytes: &[u8]) -> Result<String, VcsError> {
    String::from_utf8(bytes.to_vec()).map_err(|_| {
        VcsError::InvalidPath(
            String::from_utf8_lossy(bytes).into_owned(),
            "record is not valid UTF-8",
        )
    })
}
fn nul_fields(input: &[u8]) -> Vec<&[u8]> {
    let mut fields: Vec<&[u8]> = input.split(|b| *b == 0).collect();
    if fields.last() == Some(&b"".as_slice()) {
        fields.pop();
    }
    fields
}

/// Parse `status --porcelain=v1 -z` bytes (rename source = next field).
pub fn parse_porcelain_z(input: &[u8]) -> Result<Vec<GitFileChange>, VcsError> {
    let fields = nul_fields(input);
    let (mut out, mut i) = (Vec::new(), 0);
    while i < fields.len() {
        let record = strict(fields[i])?;
        i += 1;
        let b = record.as_bytes();
        if b.len() < 3 || b[2] != b' ' {
            return Err(parse_err("git status", "record is not 'XY path'"));
        }
        let (index, worktree) = (b[0] as char, b[1] as char);
        if !" MADRCTU?!".contains(index) || !" MADRCTU?!".contains(worktree) {
            return Err(parse_err(
                "git status",
                format!("unknown code in {record:?}"),
            ));
        }
        let path = record[3..].to_owned();
        validate_repo_relative_path(&path)?;
        let mut orig_path = None;
        if matches!(index, 'R' | 'C') || matches!(worktree, 'R' | 'C') {
            if i >= fields.len() {
                return Err(parse_err("git status", "rename record missing source"));
            }
            let orig = strict(fields[i])?;
            i += 1;
            validate_repo_relative_path(&orig)?;
            orig_path = Some(orig);
        }
        out.push(GitFileChange {
            path,
            orig_path,
            index,
            worktree,
            kind: kind_of(index, worktree).to_owned(),
            added: None,
            deleted: None,
        });
    }
    Ok(out)
}

/// One `diff --numstat -z` row. Binary rows carry `None` counts.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NumstatEntry {
    pub path: String,
    pub added: Option<u64>,
    pub deleted: Option<u64>,
}

fn numstat_count(text: &str) -> Result<Option<u64>, VcsError> {
    if text == "-" {
        return Ok(None);
    }
    text.parse()
        .map(Some)
        .map_err(|_| parse_err("git numstat", format!("bad count {text:?}")))
}

/// Parse `diff --numstat -z` bytes (renames: empty path, then src, dst).
pub fn parse_numstat_z(input: &[u8]) -> Result<Vec<NumstatEntry>, VcsError> {
    let fields = nul_fields(input);
    let (mut out, mut i) = (Vec::new(), 0);
    while i < fields.len() {
        let head = strict(fields[i])?;
        i += 1;
        let parts: Vec<&str> = head.split('\t').collect();
        if parts.len() != 3 {
            return Err(parse_err(
                "git numstat",
                format!("expected added<TAB>deleted<TAB>path, got {head:?}"),
            ));
        }
        let (added, deleted) = (numstat_count(parts[0])?, numstat_count(parts[1])?);
        if added.is_none() != deleted.is_none() {
            return Err(parse_err("git numstat", "binary counts must both be '-'"));
        }
        let path = if parts[2].is_empty() {
            if i + 1 >= fields.len() {
                return Err(parse_err("git numstat", "rename record truncated"));
            }
            validate_repo_relative_path(&strict(fields[i])?)?;
            let dst = strict(fields[i + 1])?;
            i += 2;
            dst
        } else {
            parts[2].to_owned()
        };
        validate_repo_relative_path(&path)?;
        out.push(NumstatEntry {
            path,
            added,
            deleted,
        });
    }
    Ok(out)
}

fn spec(root: &Path, args: &[&str]) -> CommandSpec {
    let mut all = vec!["-C".to_owned(), root.to_string_lossy().into_owned()];
    all.extend(args.iter().map(|a| (*a).to_owned()));
    CommandSpec::git(root, all)
}
pub fn status_argv(root: &Path) -> CommandSpec {
    spec(
        root,
        &["status", "--porcelain=v1", "-z", "--untracked-files=all"],
    )
}
pub fn numstat_argv(root: &Path, staged: bool) -> CommandSpec {
    let mut a = vec!["diff", "--numstat", "-z"];
    if staged {
        a.push("--cached");
    }
    a.push("--");
    spec(root, &a)
}
fn validate_pathspec(path: &str) -> Result<(), VcsError> {
    validate_repo_relative_path(path)?;
    if path.starts_with('-') || path.starts_with(':') {
        return Err(VcsError::InvalidPath(
            path.to_owned(),
            "unsafe pathspec (leading '-' or ':')",
        ));
    }
    Ok(())
}
fn paths_argv(root: &Path, verb: &[&str], paths: &[String]) -> Result<CommandSpec, VcsError> {
    if paths.is_empty() {
        return Err(VcsError::MissingField("paths"));
    }
    for p in paths {
        validate_pathspec(p)?;
    }
    let mut s = spec(root, verb);
    s.args.push("--".to_owned());
    s.args.extend(paths.iter().cloned());
    Ok(s)
}

/// Stage=`add --`, Unstage=`restore --staged --`, Commit=`commit -m`
/// (one arg), Diff=`diff --no-color [--cached] -- <path>`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GitAction {
    Stage(Vec<String>),
    Unstage(Vec<String>),
    Commit(String),
    Diff { path: String, staged: bool },
}
pub fn action_argv(root: &Path, action: &GitAction) -> Result<CommandSpec, VcsError> {
    match action {
        GitAction::Stage(paths) => paths_argv(root, &["add"], paths),
        GitAction::Unstage(paths) => paths_argv(root, &["restore", "--staged"], paths),
        GitAction::Commit(message) => {
            if message.trim().is_empty()
                || message
                    .chars()
                    .any(|c| c.is_control() && c != '\n' && c != '\t')
            {
                return Err(parse_err(
                    "git commit",
                    "commit message is empty or contains control characters",
                ));
            }
            Ok(spec(root, &["commit", "-m", message]))
        }
        GitAction::Diff { path, staged } => {
            validate_pathspec(path)?;
            if *staged {
                Ok(spec(root, &["diff", "--no-color", "--cached", "--", path]))
            } else {
                Ok(spec(root, &["diff", "--no-color", "--", path]))
            }
        }
    }
}
