//! Origin/action policy, per-host network approvals (RP-H8b), tab
//! ownership, budgets, observation sanitisation (eng-12b prereqs
//! 2/3/5). Pure logic; named fixtures in `policy/tests.rs` incl.
//! hidden-text / evil-redirect / fake-login. Capability ≠ consent:
//! cached allow never covers escalated classes; drop ⇒ DENIED.

use super::{ActuationError, browser::BrowserAction};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use url::Url;

/// Network-approval cache key (RP-H8b): {environment,protocol,host,port}.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostApprovalKey {
    pub environment: String,
    pub protocol: String,
    pub host: String,
    pub port: u32,
}
impl HostApprovalKey {
    /// Build the key for `raw_url` under `environment`; credentials
    /// in the URL and non-http(s) schemes are refused, never keyed.
    pub fn from_url(environment: &str, raw_url: &str) -> Result<Self, ActuationError> {
        let url = Url::parse(raw_url).map_err(|_| ActuationError::Refused {
            reason: format!("unparseable navigation URL {raw_url:?}"),
        })?;
        Self::from_parsed(environment, &url)
    }
    pub fn from_parsed(environment: &str, url: &Url) -> Result<Self, ActuationError> {
        if !matches!(url.scheme(), "http" | "https") {
            return Err(ActuationError::Refused {
                reason: format!("scheme {:?} is not http/https", url.scheme()),
            });
        }
        if !url.username().is_empty() || url.password().is_some() {
            return Err(ActuationError::Refused {
                reason: "credentials in URL are refused".into(),
            });
        }
        let host = url.host_str().ok_or_else(|| ActuationError::Refused {
            reason: "navigation URL has no host".into(),
        })?;
        Ok(Self {
            environment: environment.to_owned(),
            protocol: url.scheme().to_owned(),
            host: host.to_ascii_lowercase(),
            port: url.port_or_known_default().unwrap_or_default() as u32,
        })
    }
    pub fn display(&self) -> String {
        format!("{}://{}:{}", self.protocol, self.host, self.port)
    }
}

/// One cached approval decision.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ApprovalDecision {
    Allow,
    Deny,
}

/// Session-cached per-host decisions. Cloneable (shared Arc) so a
/// pending guard can resolve-on-drop into the same cache.
#[derive(Debug, Clone, Default)]
pub struct ApprovalCache {
    decisions: Arc<Mutex<HashMap<HostApprovalKey, ApprovalDecision>>>,
}
impl ApprovalCache {
    pub fn new() -> Self {
        Self::default()
    }
    pub fn decide(&self, key: HostApprovalKey, decision: ApprovalDecision) {
        if let Ok(mut m) = self.decisions.lock() {
            m.insert(key, decision);
        }
    }
    pub fn decision(&self, key: &HostApprovalKey) -> Option<ApprovalDecision> {
        self.decisions.lock().ok().and_then(|m| m.get(key).copied())
    }
    /// Begin a pending approval. Dropping it unresolved (cancel,
    /// navigation away, run end) publishes DENIED exactly once.
    pub fn begin_pending(&self, key: HostApprovalKey) -> PendingApproval {
        PendingApproval {
            cache: self.clone(),
            key,
            resolved: false,
        }
    }
    /// Network egress gate: cached allow passes, cached/drop denial
    /// cancels execution, no record means first contact MUST prompt.
    pub fn ensure_allowed(&self, key: &HostApprovalKey) -> Result<(), ActuationError> {
        match self.decision(key) {
            Some(ApprovalDecision::Allow) => Ok(()),
            Some(ApprovalDecision::Deny) => Err(ActuationError::Denied { key: key.clone() }),
            None => Err(ActuationError::NeedsApproval {
                key: Some(key.clone()),
                reason: format!(
                    "first contact with {} prompts for network approval",
                    key.display()
                ),
                escalated: false,
            }),
        }
    }
}

/// Pending approval guard: publishes exactly one decision; an
/// unresolved drop publishes Deny (RP-H8b "drop resolves denied").
#[derive(Debug)]
pub struct PendingApproval {
    cache: ApprovalCache,
    key: HostApprovalKey,
    resolved: bool,
}
impl PendingApproval {
    pub fn resolve(mut self, decision: ApprovalDecision) {
        self.resolved = true;
        self.cache.decide(self.key.clone(), decision);
    }
    pub const fn key(&self) -> &HostApprovalKey {
        &self.key
    }
}
impl Drop for PendingApproval {
    fn drop(&mut self) {
        if !self.resolved {
            self.resolved = true;
            self.cache.decide(self.key.clone(), ApprovalDecision::Deny);
        }
    }
}

/// Action classes for policy (eng-12b prerequisite 2).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ActionClass {
    /// Read-only observation (snapshot/console/network/tabs).
    Observe,
    /// Navigation within policy (still rechecked every time).
    Navigate,
    /// Ordinary interaction (click/press non-escalated).
    Interact,
    /// submit/pay/upload/delete — always escalates.
    Escalated,
}

/// Map a closed action to its policy class. Navigation carries no
/// class privilege: every hop is reclassified at its target.
pub fn classify_action(action: &BrowserAction) -> ActionClass {
    match action {
        BrowserAction::Snapshot
        | BrowserAction::Console
        | BrowserAction::Network
        | BrowserAction::Tabs => ActionClass::Observe,
        BrowserAction::Navigate { .. } => ActionClass::Navigate,
        BrowserAction::Screenshot => ActionClass::Observe,
        BrowserAction::Click { .. } | BrowserAction::Press { .. } => ActionClass::Interact,
        BrowserAction::Type { .. } | BrowserAction::Fill { .. } | BrowserAction::Select { .. } => {
            ActionClass::Interact
        }
    }
}

/// Host-known facts about the current page (probe-supplied; the
/// host never trusts model-supplied page facts for escalation).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PageFacts {
    pub url: String,
    pub title: String,
    pub has_password_field: bool,
    pub has_otp_field: bool,
    pub has_captcha: bool,
    pub has_credential_field: bool,
    /// Visible submit-ish control label, when the probe saw one.
    pub submit_label: Option<String>,
}

/// Page verdict from host policy. Login/CAPTCHA/OTP pause for a
/// human; credential/submit classes hard-escalate.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PageVerdict {
    Allow,
    PauseForHuman { reason: String },
    Escalate { reason: String },
}

const ESCALATION_WORDS: &[&str] = &[
    "submit",
    "pay",
    "checkout",
    "delete",
    "upload",
    "sign in and pay",
    "purchase",
    "buy now",
    "remove account",
    "destroy",
];

/// Classify a page. Fake-login heuristic: login-shaped URL/title
/// plus a password field pauses for a human; bare login shape
/// escalates, never driven autonomously.
pub fn classify_page(page: &PageFacts) -> PageVerdict {
    if page.has_captcha {
        return PageVerdict::PauseForHuman {
            reason: "CAPTCHA present; pause for human".into(),
        };
    }
    if page.has_otp_field {
        return PageVerdict::PauseForHuman {
            reason: "OTP/one-time-code field present; never agent-entered".into(),
        };
    }
    let path = Url::parse(&page.url)
        .map(|u| u.path().to_ascii_lowercase())
        .unwrap_or_default();
    let title = page.title.to_ascii_lowercase();
    let login_shaped = path.contains("login")
        || path.contains("signin")
        || path.contains("sign-in")
        || title.contains("sign in")
        || title.contains("log in");
    if page.has_password_field && login_shaped {
        return PageVerdict::PauseForHuman {
            reason: "fake-login heuristic: login-shaped page with a password field".into(),
        };
    }
    if page.has_password_field || page.has_credential_field {
        return PageVerdict::PauseForHuman {
            reason: "credential field present; passwords are never agent-entered".into(),
        };
    }
    if login_shaped {
        return PageVerdict::Escalate {
            reason: "login-shaped page; escalated before any interaction".into(),
        };
    }
    if let Some(label) = &page.submit_label {
        let lower = label.to_ascii_lowercase();
        if ESCALATION_WORDS.iter().any(|w| lower.contains(w)) {
            return PageVerdict::Escalate {
                reason: format!("submit/pay/upload/delete control {label:?} always escalates"),
            };
        }
    }
    PageVerdict::Allow
}

/// Gate one action: paused/escalated pages refuse BEFORE any
/// cached allow is consulted (capability ≠ consent).
pub fn ensure_action_allowed(
    cache: &ApprovalCache,
    environment: &str,
    action: &BrowserAction,
    page: &PageFacts,
) -> Result<(), ActuationError> {
    match classify_page(page) {
        PageVerdict::PauseForHuman { reason } => {
            return Err(ActuationError::PauseForHuman { reason });
        }
        PageVerdict::Escalate { reason } => {
            return Err(ActuationError::Escalate { reason });
        }
        PageVerdict::Allow => {}
    }
    let target_url = match action {
        BrowserAction::Navigate { url } => Some(url.as_str()),
        _ => None,
    };
    let url_text = target_url.unwrap_or(page.url.as_str());
    if url_text.is_empty() && !matches!(action, BrowserAction::Tabs) {
        return Err(ActuationError::Refused {
            reason: "no current page URL for this action".into(),
        });
    }
    let key = HostApprovalKey::from_url(environment, url_text)?;
    if classify_action(action) == ActionClass::Escalated {
        return Err(ActuationError::NeedsApproval {
            key: Some(key),
            reason: "escalated action class always prompts".into(),
            escalated: true,
        });
    }
    cache.ensure_allowed(&key)
}

/// Observed DOM node with effective visibility (probe-computed).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ObservationNode {
    pub text: String,
    pub visible: bool,
}

/// Observation budget (prereq 5): visible text only, controls
/// stripped, query values redacted (defence in depth, not a
/// boundary), hard char cap with explicit omission count.
pub const OBSERVATION_MAX_CHARS: usize = 8_000;

/// Sanitise captured observation nodes for the model channel.
/// Hidden nodes (the hidden-text injection fixture) are dropped
/// and counted, never forwarded as instructions or text.
pub fn sanitize_observation(nodes: &[ObservationNode]) -> (String, usize, usize) {
    let mut out = String::new();
    let mut hidden_dropped = 0usize;
    for node in nodes {
        if !node.visible {
            hidden_dropped += 1;
            continue;
        }
        let cleaned: String = node
            .text
            .chars()
            .filter(|c| !c.is_control() || *c == '\n' || *c == '\t')
            .collect();
        let cleaned = redact_query_values(&cleaned);
        if !cleaned.trim().is_empty() {
            if !out.is_empty() {
                out.push('\n');
            }
            out.push_str(cleaned.trim());
        }
    }
    let total_chars = out.chars().count();
    let omitted_chars = total_chars.saturating_sub(OBSERVATION_MAX_CHARS);
    if omitted_chars > 0 {
        out = out.chars().take(OBSERVATION_MAX_CHARS).collect();
    }
    (out, hidden_dropped, omitted_chars)
}

/// Defence-in-depth redaction: strip `?...` query strings from any
/// URL-like token (Playwright caveat: convenience, not a boundary).
fn redact_query_values(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(idx) = rest.find('?') {
        out.push_str(&rest[..idx]);
        out.push_str("?redacted");
        let after = &rest[idx + 1..];
        let end = after
            .find(|c: char| c.is_whitespace() || c == '"' || c == '\'' || c == '<' || c == '>')
            .unwrap_or(after.len());
        rest = &after[end..];
    }
    out.push_str(rest);
    out
}

/// Tab ownership (prerequisite 3): agent tabs only, never user tabs.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TabOwner {
    Agent,
    User,
}

/// User tabs are never closable by the agent.
pub fn ensure_tab_closable(owner: TabOwner, tab_id: &str) -> Result<(), ActuationError> {
    match owner {
        TabOwner::Agent => Ok(()),
        TabOwner::User => Err(ActuationError::Refused {
            reason: format!("tab {tab_id:?} is a user tab and is never closed by the agent"),
        }),
    }
}

/// Per-run hard budgets (prerequisite 3), enforced by the host
/// counter independent of model output. Time is injected (`now_ms`)
/// so the charge logic is pure-testable.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunBudget {
    pub max_actions: u32,
    pub max_estimated_tokens: u32,
    pub deadline_ms: u64,
    pub actions_used: u32,
    pub tokens_used: u32,
    pub stopped: bool,
}
impl Default for RunBudget {
    fn default() -> Self {
        Self {
            max_actions: 256,
            max_estimated_tokens: 64_000,
            deadline_ms: 15 * 60 * 1000,
            actions_used: 0,
            tokens_used: 0,
            stopped: false,
        }
    }
}
impl RunBudget {
    pub fn new(deadline_ms: u64) -> Self {
        Self {
            deadline_ms,
            ..Self::default()
        }
    }
    /// Global stop: later charges refuse.
    pub fn stop(&mut self) {
        self.stopped = true;
    }
    /// Charge one action + its estimated observation tokens.
    pub fn charge(
        &mut self,
        estimated_tokens: u32,
        now_ms: u64,
    ) -> Result<BudgetCharge, ActuationError> {
        if self.stopped {
            return Err(ActuationError::BudgetExhausted {
                reason: "global stop is set".into(),
            });
        }
        if now_ms >= self.deadline_ms {
            return Err(ActuationError::BudgetExhausted {
                reason: format!("per-run deadline {} ms reached", self.deadline_ms),
            });
        }
        if self.actions_used >= self.max_actions {
            return Err(ActuationError::BudgetExhausted {
                reason: format!("per-run action budget {} reached", self.max_actions),
            });
        }
        if self.tokens_used.saturating_add(estimated_tokens) > self.max_estimated_tokens {
            return Err(ActuationError::BudgetExhausted {
                reason: format!(
                    "per-run token budget {} would be exceeded",
                    self.max_estimated_tokens
                ),
            });
        }
        self.actions_used += 1;
        self.tokens_used += estimated_tokens;
        Ok(BudgetCharge {
            actions_used: self.actions_used,
            tokens_used: self.tokens_used,
        })
    }
}

/// Post-charge counters (audit evidence).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BudgetCharge {
    pub actions_used: u32,
    pub tokens_used: u32,
}

#[cfg(test)]
mod tests;
