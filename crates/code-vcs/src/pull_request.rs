//! PR context prep (R-11) from given data; no network/`gh` here.

use crate::github::{RemoteDirection, RemoteEntry, RemoteRef, build_pr_url, parse_remote_v};
use crate::{VcsError, parse_err};
use redchats_code_core::paths::MAX_PATH_BYTES;
use serde::{Deserialize, Serialize};

/// Parsed `## …` branch header (`status --branch`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchInfo {
    pub branch: Option<String>,
    pub upstream: Option<String>,
    pub ahead: Option<u64>,
    pub behind: Option<u64>,
    pub detached: bool,
}

fn info(
    branch: Option<String>,
    upstream: Option<String>,
    ahead: Option<u64>,
    behind: Option<u64>,
    detached: bool,
) -> BranchInfo {
    BranchInfo {
        branch,
        upstream,
        ahead,
        behind,
        detached,
    }
}

/// `git check-ref-format` rules for `refs/heads/<name>`, as a fence.
pub fn validate_branch_name(branch: &str) -> Result<(), VcsError> {
    let bad = || VcsError::InvalidBranch(branch.to_owned());
    if branch.is_empty()
        || branch.len() > MAX_PATH_BYTES
        || branch == "@"
        || branch.starts_with(['-', '/'])
        || branch.ends_with('/')
        || branch.contains("..")
        || branch.contains("@{")
        || branch.ends_with(".lock")
        || branch
            .chars()
            .any(|c| c.is_control() || c.is_whitespace() || "~^:?*[\\".contains(c))
    {
        return Err(bad());
    }
    if branch
        .split('/')
        .any(|c| c.is_empty() || c.starts_with('.') || c.ends_with(".lock") || c.ends_with('.'))
    {
        return Err(bad());
    }
    Ok(())
}

/// Parse the first `## ` line of `status --branch` output, including
/// detached HEAD, no-commits-yet, and `[ahead N, behind M]` / `[gone]`.
pub fn parse_branch_header(output: &str) -> Result<BranchInfo, VcsError> {
    let line = output
        .lines()
        .find(|l| l.starts_with("## "))
        .ok_or_else(|| parse_err("git branch header", "no '## ' line"))?;
    let rest = &line[3..];
    if rest == "HEAD (no branch)" {
        return Ok(info(None, None, None, None, true));
    }
    if let Some(name) = rest.strip_prefix("No commits yet on ") {
        validate_branch_name(name)?;
        return Ok(info(Some(name.to_owned()), None, None, None, false));
    }
    let (refs, bracket) = match rest.split_once(" [") {
        Some((r, b)) => (r, Some(b.trim_end_matches(']'))),
        None => (rest, None),
    };
    let (branch, upstream) = match refs.split_once("...") {
        Some((b, u)) => (b, Some(u.to_owned())),
        None => (refs, None),
    };
    validate_branch_name(branch)?;
    if let Some(u) = &upstream
        && (u.is_empty() || u.chars().any(|c| c.is_whitespace()))
    {
        return Err(parse_err("git branch header", "bad upstream"));
    }
    let (mut ahead, mut behind) = (None, None);
    if let Some(b) = bracket {
        for part in b.split(", ") {
            let w: Vec<&str> = part.split(' ').collect();
            match w.as_slice() {
                ["ahead", n] => {
                    ahead =
                        Some(n.parse().map_err(|_| {
                            parse_err("git branch header", format!("bad ahead {n:?}"))
                        })?)
                }
                ["behind", n] => {
                    behind =
                        Some(n.parse().map_err(|_| {
                            parse_err("git branch header", format!("bad behind {n:?}"))
                        })?)
                }
                ["gone"] => {}
                _ => return Err(parse_err("git branch header", format!("bad bracket {b:?}"))),
            }
        }
    }
    Ok(info(
        Some(branch.to_owned()),
        upstream,
        ahead,
        behind,
        false,
    ))
}

/// A full HEAD sha: 40-hex (sha1) or 64-hex (sha256) `rev-parse` output.
pub fn parse_head_sha(output: &str) -> Result<String, VcsError> {
    let text = output.trim();
    if (text.len() == 40 || text.len() == 64) && text.chars().all(|c| c.is_ascii_hexdigit()) {
        Ok(text.to_owned())
    } else {
        Err(parse_err("git rev-parse HEAD", format!("bad sha {text:?}")))
    }
}

/// Parse `rev-parse … @{u}` output (`<remote>/<branch>`).
pub fn parse_upstream(output: &str) -> Result<String, VcsError> {
    let text = output.trim();
    let (remote, branch) = text
        .split_once('/')
        .ok_or_else(|| parse_err("git upstream", format!("bad upstream {text:?}")))?;
    if remote.is_empty() || text == "HEAD" {
        return Err(parse_err("git upstream", format!("bad upstream {text:?}")));
    }
    validate_branch_name(branch)
        .map_err(|_| parse_err("git upstream", format!("bad upstream branch {branch:?}")))?;
    Ok(text.to_owned())
}

/// Why PR actions are disabled (first match wins, in this order:
/// detached, no remote, non-GitHub remote, missing HEAD sha).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PrDisabledReason {
    DetachedHead,
    NoRemote,
    RemoteNotGitHub,
    MissingHeadSha,
}

/// Given-data input for [`build_context`] (host probes, already run).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PullRequestContextInput {
    pub branch: Option<String>,
    pub head_sha: Option<String>,
    pub upstream: Option<String>,
    pub remotes: Vec<RemoteEntry>,
}

/// Pinned context: branch/commit/remote always carried, even if closed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PullRequestContext {
    pub branch: Option<String>,
    pub head_sha: Option<String>,
    pub upstream: Option<String>,
    pub remote_name: Option<String>,
    pub remote: Option<RemoteRef>,
    pub is_github: bool,
    pub base_branch: Option<String>,
    pub can_open: bool,
    pub disabled_reason: Option<PrDisabledReason>,
}

fn pick_remote<'a>(
    remotes: &'a [RemoteEntry],
    upstream_remote: Option<&str>,
) -> Option<&'a RemoteEntry> {
    let fetch = |r: &&RemoteEntry| r.direction == RemoteDirection::Fetch;
    remotes
        .iter()
        .filter(fetch)
        .find(|r| r.name == "origin")
        .or_else(|| {
            upstream_remote.and_then(|n| remotes.iter().filter(fetch).find(|r| r.name == n))
        })
        .or_else(|| remotes.iter().find(fetch))
        .or_else(|| remotes.first())
}

/// Build pinned context from given data. Remote preference: `origin`
/// fetch, then the upstream's remote fetch, then first fetch row.
pub fn build_context(input: PullRequestContextInput) -> Result<PullRequestContext, VcsError> {
    if let Some(b) = &input.branch {
        validate_branch_name(b)?;
    }
    if let Some(sha) = &input.head_sha {
        parse_head_sha(sha)?;
    }
    if let Some(u) = &input.upstream {
        parse_upstream(u)?;
    }
    let (up_remote, base_branch) = input
        .upstream
        .as_deref()
        .and_then(|u| u.split_once('/'))
        .map(|(r, b)| (Some(r.to_owned()), Some(b.to_owned())))
        .unwrap_or((None, None));
    let picked = pick_remote(&input.remotes, up_remote.as_deref());
    let is_github = picked.is_some_and(|r| r.target.host == "github.com");
    let disabled_reason = if input.branch.is_none() {
        Some(PrDisabledReason::DetachedHead)
    } else if picked.is_none() {
        Some(PrDisabledReason::NoRemote)
    } else if !is_github {
        Some(PrDisabledReason::RemoteNotGitHub)
    } else if input.head_sha.is_none() {
        Some(PrDisabledReason::MissingHeadSha)
    } else {
        None
    };
    Ok(PullRequestContext {
        branch: input.branch,
        head_sha: input.head_sha,
        upstream: input.upstream,
        remote_name: picked.map(|r| r.name.clone()),
        remote: picked.map(|r| r.target.clone()),
        is_github,
        base_branch,
        can_open: disabled_reason.is_none(),
        disabled_reason,
    })
}

/// Known number opens the PR; else compare `base...branch` (offers
/// creation). Never an invented polling/API lookup.
pub fn build_open_url(
    ctx: &PullRequestContext,
    pr_number: Option<u32>,
) -> Result<String, VcsError> {
    let branch = ctx
        .branch
        .as_deref()
        .ok_or(VcsError::MissingField("branch"))?;
    validate_branch_name(branch)?;
    let remote = ctx
        .remote
        .as_ref()
        .ok_or(VcsError::MissingField("remote"))?;
    if !ctx.is_github || remote.host != "github.com" {
        return Err(VcsError::InvalidRemote(remote.original.clone()));
    }
    if ctx.head_sha.is_none() {
        return Err(VcsError::MissingField("headSha"));
    }
    if let Some(n) = pr_number {
        return build_pr_url(&remote.owner, &remote.repo, n);
    }
    let base = ctx
        .base_branch
        .as_deref()
        .ok_or(VcsError::MissingField("baseRef"))?;
    validate_branch_name(base)?;
    let text = format!(
        "https://github.com/{}/{}/compare/{}...{}",
        remote.owner, remote.repo, base, branch
    );
    url::Url::parse(&text).map_err(|_| VcsError::InvalidRemote(text.clone()))?;
    Ok(text)
}

/// Compose [`build_context`] from raw probe outputs (header, HEAD,
/// optional upstream, `remote -v`).
pub fn context_from_outputs(
    branch_header_output: &str,
    head_output: &str,
    upstream_output: Option<&str>,
    remote_v_output: &str,
) -> Result<PullRequestContext, VcsError> {
    let info = parse_branch_header(branch_header_output)?;
    let head_sha = parse_head_sha(head_output)?;
    let upstream = match upstream_output {
        Some(u) => Some(parse_upstream(u)?),
        None => None,
    };
    build_context(PullRequestContextInput {
        branch: info.branch,
        head_sha: Some(head_sha),
        upstream,
        remotes: parse_remote_v(remote_v_output)?,
    })
}
