//! Egress policy: pure, fail-closed host allow/deny decisions.
//!
//! Matching is deliberately "glob-lite" and hand-rolled (no regex/glob
//! dependency):
//!
//! - an exact pattern matches only that host (`api.example.com`);
//! - a leading `*.` suffix wildcard matches any host ending in
//!   `.<suffix>` with a non-empty prefix (`*.example.com` matches
//!   `a.example.com` and `a.b.example.com`, but not `example.com`,
//!   `badexample.com`, or `example.com.evil.com`);
//! - the lone pattern `*` matches every non-empty host.
//!
//! A `*` anywhere else is not special and is matched literally.
//! Hosts and patterns are compared case-insensitively, a single
//! trailing `.` (DNS root) is ignored, and a bracketed IPv6 literal
//! (`[::1]`) is unwrapped before comparison.

use serde::{Deserialize, Serialize};

/// Fail-closed egress policy.
///
/// An empty `allow_hosts` denies everything (see [`NetworkPolicy::decide`]);
/// `deny_hosts` is consulted first and always wins over the allowlist.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct NetworkPolicy {
    /// Host patterns the policy may allow (glob-lite, see module docs).
    pub allow_hosts: Vec<String>,
    /// Host patterns the policy always denies. Deny wins over allow.
    pub deny_hosts: Vec<String>,
}

/// Outcome of [`NetworkPolicy::decide`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum NetDecision {
    /// The host may be contacted.
    Allow,
    /// The host may not be contacted; `reason` says why (also the
    /// deny case is the fail-closed default).
    Deny {
        /// Human-readable explanation, suitable for logs/UI.
        reason: String,
    },
}

impl NetDecision {
    /// `true` only for [`NetDecision::Allow`].
    pub fn is_allow(&self) -> bool {
        matches!(self, NetDecision::Allow)
    }
}

impl NetworkPolicy {
    /// Build a policy from explicit allow and deny pattern lists.
    pub fn new(allow_hosts: Vec<String>, deny_hosts: Vec<String>) -> Self {
        Self {
            allow_hosts,
            deny_hosts,
        }
    }

    /// Allow only `hosts` (glob-lite patterns); deny everything else.
    pub fn allow_only(allow_hosts: Vec<String>) -> Self {
        Self {
            allow_hosts,
            deny_hosts: Vec::new(),
        }
    }

    /// The fail-closed default: empty allowlist, so every host is denied.
    pub fn default_deny() -> Self {
        Self::default()
    }

    /// Builder-style: append one allow pattern.
    #[must_use]
    pub fn allow_host(mut self, host: impl Into<String>) -> Self {
        self.allow_hosts.push(host.into());
        self
    }

    /// Builder-style: append one deny pattern (deny wins over allow).
    #[must_use]
    pub fn deny_host(mut self, host: impl Into<String>) -> Self {
        self.deny_hosts.push(host.into());
        self
    }

    /// Decide whether `host` may be contacted.
    ///
    /// The deny list is checked first and wins. If the allowlist is
    /// empty the decision is deny (fail-closed default), even if the
    /// host matched nothing in the deny list.
    ///
    /// `port` is **intentionally ignored** by this policy version:
    /// decisions are host-only, so the same host is allowed/denied on
    /// every port. The parameter is kept so call sites carry the
    /// destination explicitly; a caller needing port-sensitive rules
    /// must enforce them separately rather than expecting this
    /// function to discriminate by port.
    pub fn decide(&self, host: &str, port: u16) -> NetDecision {
        let _ = port; // documented host-only policy, see above.
        let host = normalize_host(host);
        if host.is_empty() {
            return NetDecision::Deny {
                reason: "empty host".to_owned(),
            };
        }
        if let Some(pattern) = self
            .deny_hosts
            .iter()
            .find(|pattern| matches_pattern(pattern, &host))
        {
            return NetDecision::Deny {
                reason: format!("host `{host}` matched deny pattern `{pattern}`"),
            };
        }
        if self.allow_hosts.is_empty() {
            return NetDecision::Deny {
                reason: "empty allowlist denies all hosts (fail-closed default)".to_owned(),
            };
        }
        if self
            .allow_hosts
            .iter()
            .any(|pattern| matches_pattern(pattern, &host))
        {
            NetDecision::Allow
        } else {
            NetDecision::Deny {
                reason: format!("host `{host}` is not in the allowlist"),
            }
        }
    }
}

/// Lowercase, trim whitespace, drop a trailing root dot, and unwrap
/// bracketed IPv6 literals (`[::1]` -> `::1`).
fn normalize_host(input: &str) -> String {
    let trimmed = input.trim();
    let unwrapped = trimmed
        .strip_prefix('[')
        .and_then(|rest| rest.strip_suffix(']'))
        .unwrap_or(trimmed);
    unwrapped.trim_end_matches('.').to_ascii_lowercase()
}

/// Glob-lite match of an already-normalized `host` against a raw
/// pattern (the pattern is normalized here).
fn matches_pattern(pattern: &str, host: &str) -> bool {
    let pattern = normalize_host(pattern);
    if pattern == "*" {
        return !host.is_empty();
    }
    if let Some(suffix) = pattern.strip_prefix("*.") {
        if suffix.is_empty() {
            return false;
        }
        // Require a dot boundary and a non-empty prefix label(s), so
        // `*.example.com` rejects `example.com` and `badexample.com`.
        return host.len() > suffix.len() + 1 && host.ends_with(&format!(".{suffix}"));
    }
    pattern == host
}

/// Extract the host from a URL by hand (no URL parser dependency).
///
/// Strips the scheme (`scheme://`), any userinfo (`user:pass@`), the
/// port (`:443`), and any path/query/fragment. A bracketed IPv6
/// literal returns its inner address: `[::1]:443` -> `::1`.
/// The result is lowercased and a trailing root dot is dropped.
/// Returns `None` when no non-empty host is present.
pub fn host_of_url(url: &str) -> Option<String> {
    let trimmed = url.trim();
    // Authority is everything before the first path/query/fragment
    // delimiter, after an optional `scheme://` (or bare `//`).
    let after_scheme = match trimmed.find("://") {
        Some(idx) => &trimmed[idx + 3..],
        None => trimmed.strip_prefix("//").unwrap_or(trimmed),
    };
    let authority_end = after_scheme
        .find(['/', '?', '#'])
        .unwrap_or(after_scheme.len());
    let authority = &after_scheme[..authority_end];
    // Drop userinfo: everything up to the last '@'.
    let host_port = match authority.rfind('@') {
        Some(idx) => &authority[idx + 1..],
        None => authority,
    };
    if let Some(rest) = host_port.strip_prefix('[') {
        // Bracketed IPv6: host is up to the closing bracket; anything
        // after it (e.g. `:443`) is the port.
        let end = rest.find(']')?;
        let host = &rest[..end];
        if host.is_empty() {
            return None;
        }
        return Some(host.to_ascii_lowercase());
    }
    // Unbracketed: strip the port. A bare authority containing more
    // than one colon is treated as an unbracketed IPv6 literal and
    // returned whole rather than mistaken for host:port.
    let host = match host_port.matches(':').count() {
        0 => host_port,
        1 => host_port.split(':').next().unwrap_or(host_port),
        _ => host_port,
    };
    let host = host.trim_end_matches('.').to_ascii_lowercase();
    (!host.is_empty()).then_some(host)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn allow(patterns: &[&str]) -> NetworkPolicy {
        NetworkPolicy::allow_only(patterns.iter().map(|s| (*s).to_owned()).collect())
    }

    #[test]
    fn exact_match_allows_and_other_hosts_deny() {
        let policy = allow(&["api.example.com"]);
        assert_eq!(policy.decide("api.example.com", 443), NetDecision::Allow);
        assert!(!policy.decide("other.example.com", 443).is_allow());
        assert!(matches!(
            policy.decide("other.example.com", 443),
            NetDecision::Deny { .. }
        ));
    }

    #[test]
    fn deny_list_wins_over_allow() {
        let policy = NetworkPolicy::new(
            vec!["*.example.com".to_owned()],
            vec!["blocked.example.com".to_owned()],
        );
        assert!(matches!(
            policy.decide("blocked.example.com", 443),
            NetDecision::Deny { .. }
        ));
        assert_eq!(policy.decide("ok.example.com", 443), NetDecision::Allow);
    }

    #[test]
    fn empty_allowlist_denies_all_fail_closed() {
        for policy in [NetworkPolicy::default_deny(), NetworkPolicy::default()] {
            assert!(matches!(
                policy.decide("anything.example.com", 443),
                NetDecision::Deny { .. }
            ));
        }
        // Even a matching deny pattern is not needed; reason differs but
        // the decision stays Deny.
        let deny_only = NetworkPolicy::new(vec![], vec!["x.com".to_owned()]);
        assert!(!deny_only.decide("x.com", 80).is_allow());
        assert!(!deny_only.decide("y.com", 80).is_allow());
    }

    #[test]
    fn suffix_wildcard_matches_subdomains_only() {
        let policy = allow(&["*.example.com"]);
        assert_eq!(policy.decide("a.example.com", 443), NetDecision::Allow);
        assert_eq!(policy.decide("a.b.example.com", 443), NetDecision::Allow);
        assert!(!policy.decide("example.com", 443).is_allow());
        assert!(!policy.decide("badexample.com", 443).is_allow());
        assert!(!policy.decide("example.com.evil.com", 443).is_allow());
    }

    #[test]
    fn star_matches_any_host() {
        let policy = allow(&["*"]);
        assert_eq!(policy.decide("anything.at.all", 1), NetDecision::Allow);
        assert_eq!(policy.decide("::1", 65535), NetDecision::Allow);
    }

    #[test]
    fn matching_is_case_insensitive_and_ignores_trailing_dot_and_port() {
        let policy = allow(&["API.Example.COM."]);
        assert_eq!(policy.decide("Api.Example.Com", 443), NetDecision::Allow);
        // Port is documented as ignored: same host, any port.
        assert_eq!(policy.decide("api.example.com", 80), NetDecision::Allow);
        assert_eq!(policy.decide("api.example.com", 9999), NetDecision::Allow);
    }

    #[test]
    fn empty_host_denies() {
        let policy = allow(&["*"]);
        assert!(!policy.decide("", 443).is_allow());
        assert!(!policy.decide("  ", 443).is_allow());
    }

    #[test]
    fn builder_constructors_compose() {
        let policy = NetworkPolicy::default_deny()
            .allow_host("a.example.com")
            .deny_host("a.example.com");
        assert!(!policy.decide("a.example.com", 443).is_allow());
        let _ = NetworkPolicy::new(vec!["a".into()], vec!["b".into()]);
    }

    #[test]
    fn host_of_url_strips_scheme_port_path_and_query() {
        assert_eq!(
            host_of_url("https://example.com:8443/path?q=1#frag").as_deref(),
            Some("example.com")
        );
        assert_eq!(
            host_of_url("http://example.com").as_deref(),
            Some("example.com")
        );
        assert_eq!(
            host_of_url("example.com/path").as_deref(),
            Some("example.com")
        );
        assert_eq!(
            host_of_url("//example.com/x").as_deref(),
            Some("example.com")
        );
    }

    #[test]
    fn host_of_url_strips_userinfo_and_lowercases() {
        assert_eq!(
            host_of_url("https://User:Pass@EXAMPLE.com/x").as_deref(),
            Some("example.com")
        );
    }

    #[test]
    fn host_of_url_ipv6_bracket() {
        assert_eq!(
            host_of_url("https://[::1]:443/path").as_deref(),
            Some("::1")
        );
        assert_eq!(
            host_of_url("https://user@[2001:DB8::1]/").as_deref(),
            Some("2001:db8::1")
        );
    }

    #[test]
    fn host_of_url_missing_host_is_none() {
        assert_eq!(host_of_url(""), None);
        assert_eq!(host_of_url("https://"), None);
        assert_eq!(host_of_url("https:///path"), None);
        assert_eq!(host_of_url("https://[::1/path"), None);
    }

    #[test]
    fn serde_roundtrip() {
        let policy = NetworkPolicy::new(
            vec!["*.example.com".to_owned()],
            vec!["blocked.example.com".to_owned()],
        );
        let json = serde_json::to_string(&policy).expect("serialize");
        let back: NetworkPolicy = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, policy);
    }
}
