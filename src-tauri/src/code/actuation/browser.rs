//! RP-U10 browser T2 dispatcher: a Rust-owned CLOSED action enum
//! (no model-supplied JS string; no `evaluate`/`run_code` variant
//! exists to default-off), gated by the V-12 checklist. There is
//! deliberately NO separate-browser-process backend in this build
//! (E1/E2 live legs recorded `unavailable-by-platform` in `gate`),
//! so execution refuses at the gate first and at the missing
//! backend second — it can never fall back to the Tauri webview
//! or fake an action. Hosted T3 has no variant and no code path.

use super::gate::{ensure_t2_allowed, evaluate_gates, recorded_gate_evidence};
use super::policy::{ApprovalCache, PageFacts};
use super::{ActuationError, unavailable};
use serde::{Deserialize, Serialize};

/// Closed action enum (RP-U10 verbatim list). `evaluate` /
/// `run_code` are absent by construction: arbitrary JS from model
/// output would be RCE-equivalent and separately approved if ever.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum BrowserAction {
    Navigate { url: String },
    Click { target: String },
    Type { target: String, text: String },
    Fill { target: String, value: String },
    Select { target: String, value: String },
    Press { key: String },
    Snapshot,
    Screenshot,
    Console,
    Network,
    Tabs,
}

impl BrowserAction {
    /// Wire kind spelling (bridge mirror).
    pub const fn wire_name(&self) -> &'static str {
        match self {
            Self::Navigate { .. } => "navigate",
            Self::Click { .. } => "click",
            Self::Type { .. } => "type",
            Self::Fill { .. } => "fill",
            Self::Select { .. } => "select",
            Self::Press { .. } => "press",
            Self::Snapshot => "snapshot",
            Self::Screenshot => "screenshot",
            Self::Console => "console",
            Self::Network => "network",
            Self::Tabs => "tabs",
        }
    }

    /// Bounded-input validation: targets/values are data, never
    /// script. Length/control caps keep one action one small record.
    pub fn validate(&self) -> Result<(), ActuationError> {
        fn field(name: &str, value: &str, max: usize) -> Result<(), ActuationError> {
            if value.is_empty() {
                return Err(ActuationError::Refused {
                    reason: format!("action field {name} is empty"),
                });
            }
            if value.chars().count() > max {
                return Err(ActuationError::CapExceeded {
                    cap: "browser-action-field-chars",
                    detail: format!("{name} exceeds {max} chars"),
                });
            }
            if value.chars().any(char::is_control) {
                return Err(ActuationError::Refused {
                    reason: format!("action field {name} contains control characters"),
                });
            }
            Ok(())
        }
        match self {
            Self::Navigate { url } => field("url", url, 4096),
            Self::Click { target } => field("target", target, 256),
            Self::Type { target, text } => {
                field("target", target, 256)?;
                field("text", text, 4096)
            }
            Self::Fill { target, value } | Self::Select { target, value } => {
                field("target", target, 256)?;
                field("value", value, 4096)
            }
            Self::Press { key } => field("key", key, 64),
            Self::Snapshot | Self::Screenshot | Self::Console | Self::Network | Self::Tabs => {
                Ok(())
            }
        }
    }
}

/// The eleven wire kinds, verbatim (bridge B-U3 mirror).
pub const BROWSER_ACTION_KINDS: [&str; 11] = [
    "navigate",
    "click",
    "type",
    "fill",
    "select",
    "press",
    "snapshot",
    "screenshot",
    "console",
    "network",
    "tabs",
];

/// Wire kind list as owned strings (protocol/bridge consumers).
pub fn wire_action_kinds() -> Vec<&'static str> {
    BROWSER_ACTION_KINDS.to_vec()
}

/// Strict parse: the `kind` must be one of the eleven closed verbs
/// BEFORE deserialisation, so `evaluate`/`run_code`/`hosted` (and
/// any future T3 spelling) refuse as unknown actions, never as JS.
pub fn parse_browser_action(value: &serde_json::Value) -> Result<BrowserAction, ActuationError> {
    let kind = value
        .get("kind")
        .and_then(serde_json::Value::as_str)
        .ok_or_else(|| ActuationError::Refused {
            reason: "browser action requires a string `kind`".into(),
        })?;
    if !BROWSER_ACTION_KINDS.contains(&kind) {
        return Err(ActuationError::Refused {
            reason: format!(
                "unknown browser action {kind:?}; the closed enum is navigate|click|type|fill|select|press|snapshot|screenshot|console|network|tabs (no evaluate/run_code, no hosted tier)"
            ),
        });
    }
    let action: BrowserAction =
        serde_json::from_value(value.clone()).map_err(|e| ActuationError::Refused {
            reason: format!("browser action {kind:?} invalid: {e}"),
        })?;
    action.validate()?;
    Ok(action)
}

/// Workspace scope axis (prerequisite 7 / gate g7): Code only.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WorkspaceScope {
    Code,
    Chat,
    Work,
}

/// Result of a would-be T2 action. In this build `execute` never
/// returns `Ok` (see module doc); the shape exists so the bridge
/// ticket path has one typed home when a backend ever ships.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserActionResult {
    pub action: String,
    pub ok: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    /// Visible agent presence label (prerequisite 3).
    pub agent_badge: String,
}

/// Gated dispatcher. Holds NO browser process: gate state is
/// re-evaluated from recorded evidence on every call so a stale
/// "allowed" can never outlive the evidence.
pub struct BrowserDispatcher {
    scope: WorkspaceScope,
}

impl BrowserDispatcher {
    pub const fn new(scope: WorkspaceScope) -> Self {
        Self { scope }
    }
    pub const fn scope(&self) -> WorkspaceScope {
        self.scope
    }

    /// Execute one closed action. Refusal order is normative:
    /// (1) scope g7, (2) seven-gate state, (3) missing backend.
    /// Policy/page checks (`policy::ensure_action_allowed`) run
    /// ahead of any future backend dispatch unchanged.
    pub fn execute(
        &self,
        action: &BrowserAction,
        _cache: &ApprovalCache,
        _page: &PageFacts,
    ) -> Result<BrowserActionResult, ActuationError> {
        action.validate()?;
        if self.scope != WorkspaceScope::Code {
            return Err(ActuationError::Refused {
                reason: "browser actuation is Code-workspace only (gate g7)".into(),
            });
        }
        let results = evaluate_gates(&recorded_gate_evidence());
        ensure_t2_allowed(&results)?;
        Err(unavailable(
            "e1-cdp/e2-tokens",
            "no separate browser process backend is shipped in this build; \
             the closed enum is never executed on the Tauri webview",
        ))
    }
}

/// E2 measurement harness (pure): estimated tokens for captured
/// DOM/snapshot text, mirroring the session estimator default
/// (ceil(bytes/4), always flagged as an estimate — never a
/// provider-exact count). Live sidecar spawn is NOT implied.
pub fn estimate_tokens(text: &str) -> u32 {
    let bytes = text.len() as u32;
    bytes.div_ceil(4)
}

/// E2 tokens/page measurement over one captured page text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageMeasurement {
    pub bytes: usize,
    pub estimated_tokens: u32,
    pub actions_per_minute: u32,
}

/// Measure one fixture page: token estimate + observed throughput
/// (`actions` over `elapsed_ms`; zero elapsed never divides).
pub fn measure_page(text: &str, actions: u32, elapsed_ms: u64) -> PageMeasurement {
    let actions_per_minute = (u64::from(actions) * 60_000)
        .checked_div(elapsed_ms)
        .unwrap_or(0) as u32;
    PageMeasurement {
        bytes: text.len(),
        estimated_tokens: estimate_tokens(text),
        actions_per_minute,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::code::actuation::policy::ApprovalCache;

    #[test]
    fn closed_enum_has_exactly_the_eleven_verbs_no_js_no_hosted() {
        assert_eq!(BROWSER_ACTION_KINDS.len(), 11);
        for banned in [
            "evaluate", "run_code", "run-code", "hosted", "eval", "script",
        ] {
            let value = serde_json::json!({ "kind": banned, "code": "alert(1)" });
            let err = parse_browser_action(&value).unwrap_err();
            assert!(err.to_string().contains("closed enum"), "{banned}: {err}");
            assert!(!BROWSER_ACTION_KINDS.contains(&banned));
        }
        // Every admitted verb round-trips its wire spelling.
        for (json, wire) in [
            (
                serde_json::json!({"kind":"navigate","url":"http://localhost:5173/"}),
                "navigate",
            ),
            (serde_json::json!({"kind":"click","target":"#go"}), "click"),
            (
                serde_json::json!({"kind":"type","target":"#q","text":"hi"}),
                "type",
            ),
            (
                serde_json::json!({"kind":"fill","target":"#q","value":"hi"}),
                "fill",
            ),
            (
                serde_json::json!({"kind":"select","target":"#s","value":"a"}),
                "select",
            ),
            (serde_json::json!({"kind":"press","key":"Enter"}), "press"),
            (serde_json::json!({"kind":"snapshot"}), "snapshot"),
            (serde_json::json!({"kind":"screenshot"}), "screenshot"),
            (serde_json::json!({"kind":"console"}), "console"),
            (serde_json::json!({"kind":"network"}), "network"),
            (serde_json::json!({"kind":"tabs"}), "tabs"),
        ] {
            let action = parse_browser_action(&json).unwrap();
            assert_eq!(action.wire_name(), wire);
            let encoded = serde_json::to_value(&action).unwrap();
            assert_eq!(encoded["kind"].as_str().unwrap(), wire);
        }
    }

    #[test]
    fn g7_non_code_workspace_scope_refused() {
        let cache = ApprovalCache::new();
        let page = PageFacts::default();
        for scope in [WorkspaceScope::Chat, WorkspaceScope::Work] {
            let dispatcher = BrowserDispatcher::new(scope);
            let err = dispatcher
                .execute(&BrowserAction::Snapshot, &cache, &page)
                .unwrap_err();
            assert!(err.to_string().contains("Code-workspace only"), "{err}");
        }
    }

    #[test]
    fn t2_action_refuses_unavailable_by_platform_while_any_gate_unpassed() {
        // The recorded evidence leaves g1..g6 unavailable, so EVERY
        // closed action refuses named unavailable-by-platform —
        // there is no execution path to fake (RP-U10 acceptance).
        let dispatcher = BrowserDispatcher::new(WorkspaceScope::Code);
        let cache = ApprovalCache::new();
        let page = PageFacts {
            url: "http://localhost:5173/".into(),
            ..Default::default()
        };
        for action in [
            BrowserAction::Navigate {
                url: "http://localhost:5173/next".into(),
            },
            BrowserAction::Click {
                target: "#go".into(),
            },
            BrowserAction::Snapshot,
            BrowserAction::Screenshot,
        ] {
            let err = dispatcher.execute(&action, &cache, &page).unwrap_err();
            assert!(
                matches!(err, ActuationError::UnavailableByPlatform { .. }),
                "{}: {err}",
                action.wire_name()
            );
            assert!(err.to_string().contains("g1"), "{err}");
        }
    }

    #[test]
    fn e2_token_estimator_measures_dom_fixtures() {
        // E2 pure harness over captured-DOM-text fixtures: the
        // estimator is ceil(bytes/4) (session MC-3 default), and
        // throughput is actions×60000/elapsed with no div-by-zero.
        let fixture = "<main><h1>Checkout</h1><p>Pay now</p></main>";
        let m = measure_page(fixture, 12, 30_000);
        assert_eq!(m.bytes, fixture.len());
        assert_eq!(m.estimated_tokens, (fixture.len() as u32).div_ceil(4));
        assert_eq!(m.actions_per_minute, 24);
        assert_eq!(estimate_tokens(""), 0);
        assert_eq!(estimate_tokens("abcd"), 1);
        assert_eq!(estimate_tokens("abcde"), 2);
        assert_eq!(measure_page("x", 5, 0).actions_per_minute, 0);
    }
}
