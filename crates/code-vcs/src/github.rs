//! Pure GitHub remote parsing (no network, no `gh`).

use crate::{VcsError, parse_err};
use serde::{Deserialize, Serialize};
use url::Url;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RemoteKind {
    Https,
    SshUrl,
    SshScp,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteRef {
    pub host: String,
    pub owner: String,
    pub repo: String,
    pub kind: RemoteKind,
    pub original: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteEntry {
    pub name: String,
    pub direction: RemoteDirection,
    pub target: RemoteRef,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RemoteDirection {
    Fetch,
    Push,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrUrl {
    pub remote: RemoteRef,
    pub number: u32,
}

fn bad_remote(input: &str) -> VcsError {
    VcsError::InvalidRemote(input.to_owned())
}
fn fenced(s: &str, max: usize, ok: impl Fn(char) -> bool) -> bool {
    !s.is_empty() && s.len() <= max && s.chars().all(ok)
}
fn valid_host(h: &str) -> bool {
    fenced(h, 253, |c| {
        c.is_ascii_alphanumeric() || c == '-' || c == '.'
    }) && h.split('.').all(|l| {
        fenced(l, 63, |c| c.is_ascii_alphanumeric() || c == '-')
            && !l.starts_with('-')
            && !l.ends_with('-')
    })
}
fn valid_owner(o: &str) -> bool {
    fenced(o, 39, |c| c.is_ascii_alphanumeric() || c == '-')
        && !o.starts_with('-')
        && !o.ends_with('-')
}
fn valid_repo(r: &str) -> bool {
    fenced(r, 100, |c| {
        c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-')
    }) && r != "."
        && r != ".."
        && !r.ends_with(".git")
}
fn finish(input: &str, h: &str, o: &str, r: &str, kind: RemoteKind) -> Result<RemoteRef, VcsError> {
    let repo = r.strip_suffix(".git").unwrap_or(r);
    if !valid_host(h) || !valid_owner(o) || !valid_repo(repo) {
        return Err(bad_remote(input));
    }
    Ok(RemoteRef {
        host: h.into(),
        owner: o.into(),
        repo: repo.into(),
        kind,
        original: input.into(),
    })
}
fn two_segments<'a>(input: &'a str, s: Vec<&'a str>) -> Result<(&'a str, &'a str), VcsError> {
    match s.as_slice() {
        [o, r] | [o, r, ""] => Ok((o, r)),
        _ => Err(bad_remote(input)),
    }
}

/// Parse https/`ssh://`/scp-like remotes; credentials/non-default ports rejected.
pub fn parse_remote_url(input: &str) -> Result<RemoteRef, VcsError> {
    let text = input.trim();
    if text.is_empty() || text.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(bad_remote(input));
    }
    if let Some((scheme, _)) = text.split_once("://") {
        let url = Url::parse(text).map_err(|_| bad_remote(input))?;
        let kind = match (scheme, url.scheme()) {
            ("https", "https") => RemoteKind::Https,
            ("ssh", "ssh") => RemoteKind::SshUrl,
            _ => return Err(bad_remote(input)),
        };
        let user_ok = match kind {
            RemoteKind::Https => url.username().is_empty() && url.password().is_none(),
            _ => url.username() == "git" && url.password().is_none(),
        };
        let port_ok = matches!(
            (kind, url.port()),
            (_, None) | (RemoteKind::Https, Some(443)) | (RemoteKind::SshUrl, Some(22))
        );
        let host = url.host_str().ok_or_else(|| bad_remote(input))?;
        if !user_ok || !port_ok {
            return Err(bad_remote(input));
        }
        let segments: Vec<&str> = url
            .path_segments()
            .ok_or_else(|| bad_remote(input))?
            .collect();
        let (owner, repo) = two_segments(text, segments)?;
        finish(text, host, owner, repo, kind)
    } else {
        let (user_host, path) = text.split_once(':').ok_or_else(|| bad_remote(input))?;
        let (user, host) = user_host.split_once('@').ok_or_else(|| bad_remote(input))?;
        if user != "git" || path.is_empty() {
            return Err(bad_remote(input));
        }
        let segments: Vec<&str> = path.split('/').collect();
        let (owner, repo) = two_segments(text, segments)?;
        finish(text, host, owner, repo, RemoteKind::SshScp)
    }
}

/// Parse `git remote -v` output (`name<TAB>url (fetch|push)` rows).
pub fn parse_remote_v(output: &str) -> Result<Vec<RemoteEntry>, VcsError> {
    let mut out = Vec::new();
    for (n, line) in output.lines().enumerate() {
        if line.is_empty() {
            continue;
        }
        let fail = || parse_err("git remote -v", format!("line {}: {line:?}", n + 1));
        let (name, rest) = line.split_once('\t').ok_or_else(fail)?;
        let (url, dir) = rest.split_once(' ').ok_or_else(fail)?;
        let direction = match dir {
            "(fetch)" => RemoteDirection::Fetch,
            "(push)" => RemoteDirection::Push,
            _ => return Err(fail()),
        };
        if name.is_empty() || name.chars().any(|c| c.is_whitespace()) {
            return Err(fail());
        }
        out.push(RemoteEntry {
            name: name.to_owned(),
            direction,
            target: parse_remote_url(url)?,
        });
    }
    Ok(out)
}

/// `https://github.com/<owner>/<repo>/pull/<n>`.
pub fn build_pr_url(owner: &str, repo: &str, number: u32) -> Result<String, VcsError> {
    if !valid_owner(owner) || !valid_repo(repo) || number == 0 {
        return Err(bad_remote(&format!("{owner}/{repo}/pull/{number}")));
    }
    let text = format!("https://github.com/{owner}/{repo}/pull/{number}");
    Url::parse(&text).map_err(|_| bad_remote(&text))?;
    Ok(text)
}

/// Parse a github.com PR https URL.
pub fn parse_pr_url(input: &str) -> Result<PrUrl, VcsError> {
    let text = input.trim();
    let url = Url::parse(text).map_err(|_| bad_remote(input))?;
    if url.scheme() != "https" || url.host_str() != Some("github.com") {
        return Err(bad_remote(input));
    }
    let segments: Vec<&str> = url
        .path_segments()
        .ok_or_else(|| bad_remote(input))?
        .collect();
    let (owner, repo, pull, number) = match segments.as_slice() {
        [o, r, p, n] => (o, r, p, n),
        _ => return Err(bad_remote(input)),
    };
    let number: u32 = number.parse().map_err(|_| bad_remote(input))?;
    if *pull != "pull" || number == 0 {
        return Err(bad_remote(input));
    }
    Ok(PrUrl {
        remote: finish(text, "github.com", owner, repo, RemoteKind::Https)?,
        number,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remotes_and_pr_urls() {
        let https = parse_remote_url("https://github.com/octo/repo.git").unwrap();
        assert_eq!(
            (https.owner.as_str(), https.repo.as_str()),
            ("octo", "repo")
        );
        assert_eq!(
            parse_remote_url("git@github.com:octo/repo.git")
                .unwrap()
                .owner,
            "octo"
        );
        assert_eq!(
            parse_remote_url("ssh://git@github.com/octo/repo/")
                .unwrap()
                .repo,
            "repo"
        );
        assert_eq!(
            parse_remote_url("https://gitlab.example.com/o/r.git")
                .unwrap()
                .host,
            "gitlab.example.com"
        );
        for bad in [
            "https://user:pass@github.com/o/r.git",
            "https://github.com/o/r/extra",
            "https://github.com:8443/o/r.git",
            "ftp://github.com/o/r.git",
            "not a remote",
        ] {
            assert!(parse_remote_url(bad).is_err(), "{bad}");
        }
        let rows = parse_remote_v(
            "origin\tgit@github.com:o/r.git (fetch)\norigin\tgit@github.com:o/r.git (push)\n",
        )
        .unwrap();
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[1].direction, RemoteDirection::Push);
        assert!(parse_remote_v("origin git@github.com:o/r.git (fetch)\n").is_err());
        assert_eq!(
            build_pr_url("o", "r", 7).unwrap(),
            "https://github.com/o/r/pull/7"
        );
        assert!(build_pr_url("o", "r", 0).is_err());
        let parsed = parse_pr_url("https://github.com/o/r/pull/42").unwrap();
        assert_eq!((parsed.number, parsed.remote.repo.as_str()), (42, "r"));
        assert!(parse_pr_url("https://gitlab.com/o/r/pull/1").is_err());
        assert!(parse_pr_url("https://github.com/o/r/issues/1").is_err());
    }
}
