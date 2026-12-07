//! V-12 seven-gate mirror + E1/E2 probe findings (RP-U10).
//!
//! The TS checklist (`verification/BrowserGate.ts`, ids `g1`..`g7`
//! and probe legs `e1-screenshot|e1-console|e1-a11y|e1-cdp|e2-tokens`)
//! is the single UI state; this module mirrors its evaluation
//! host-side so the Rust dispatcher refuses on the same verdicts.
//! Honest this run (headless Linux, no sidecar binary shipped):
//! live webview/sidecar legs are `unavailable-by-platform` recorded
//! findings — Context7 (`/websites/rs_tauri`, tauri 2.13) surfaces
//! no unified webview screenshot/console/a11y/CDP API: CDP exists
//! only behind `with_webview` platform handles (WebView2 on
//! Windows), which is not a cross-platform actuation surface and
//! is never claimed as parity (eng-12b). Pure policy/estimator
//! fixtures pass as named tests in `policy`/`browser`; they do not
//! promote a live gate. Only `g7` (scope policy fully expressible
//! as host code) passes; no T2 claim is made.

use super::ActuationError;
use serde::{Deserialize, Serialize};

/// Gate ids, mirroring `BrowserGate.ts` `GateId` verbatim.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum GateId {
    #[serde(rename = "g1")]
    G1,
    #[serde(rename = "g2")]
    G2,
    #[serde(rename = "g3")]
    G3,
    #[serde(rename = "g4")]
    G4,
    #[serde(rename = "g5")]
    G5,
    #[serde(rename = "g6")]
    G6,
    #[serde(rename = "g7")]
    G7,
}
impl GateId {
    pub const ALL: [GateId; 7] = [
        GateId::G1,
        GateId::G2,
        GateId::G3,
        GateId::G4,
        GateId::G5,
        GateId::G6,
        GateId::G7,
    ];
    pub const fn wire(&self) -> &'static str {
        match self {
            Self::G1 => "g1",
            Self::G2 => "g2",
            Self::G3 => "g3",
            Self::G4 => "g4",
            Self::G5 => "g5",
            Self::G6 => "g6",
            Self::G7 => "g7",
        }
    }
}

/// One gate verdict (mirrors TS `GateVerdict`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum GateVerdict {
    Pass,
    Blocked,
    UnavailableByPlatform,
    NotRun,
}

/// Host-side evidence input (mirrors TS `GateEvidence`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GateEvidence {
    pub gate_id: GateId,
    pub evidence_ref: String,
    pub result: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

/// Evaluated gate (mirrors TS `GateResult`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GateResult {
    pub id: GateId,
    pub verdict: GateVerdict,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub evidence_ref: Option<String>,
    pub note: String,
}

/// Probe leg state (mirrors TS `ProbeLegState`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ProbeLegState {
    Pass,
    Fail,
    UnavailableByPlatform,
    NotRun,
}

/// One E1/E2 probe leg outcome, keyed by the TS leg ids.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeLegResult {
    pub id: String,
    pub state: ProbeLegState,
    pub evidence_ref: String,
    pub note: String,
}

const DEFAULT_NOTES: [(GateId, &str); 7] = [
    (
        GateId::G1,
        "No separate-process prototype evidence recorded.",
    ),
    (GateId::G2, "No origin/action policy evidence recorded."),
    (
        GateId::G3,
        "No tab-ownership/budget prototype evidence recorded.",
    ),
    (GateId::G4, "No isolated-profile evidence recorded."),
    (
        GateId::G5,
        "Injection fixtures not recorded as passing in CI.",
    ),
    (GateId::G6, "No sandbox/audit controls evidence recorded."),
    (
        GateId::G7,
        "Workspace scope is a policy statement until the prototype lands.",
    ),
];

fn default_note(id: GateId) -> String {
    DEFAULT_NOTES
        .iter()
        .find(|(g, _)| *g == id)
        .map(|(_, n)| (*n).to_owned())
        .unwrap_or_default()
}

/// Mirror of TS `evaluateGates`: missing evidence is `not-run`;
/// `pass` needs an evidence record; anything else never passes.
pub fn evaluate_gates(evidence: &[GateEvidence]) -> Vec<GateResult> {
    GateId::ALL
        .iter()
        .map(|id| match evidence.iter().find(|e| e.gate_id == *id) {
            None => GateResult {
                id: *id,
                verdict: GateVerdict::NotRun,
                evidence_ref: None,
                note: default_note(*id),
            },
            Some(item) => {
                let verdict = match item.result.as_str() {
                    "pass" => GateVerdict::Pass,
                    "unavailable-by-platform" => GateVerdict::UnavailableByPlatform,
                    _ => GateVerdict::Blocked,
                };
                GateResult {
                    id: *id,
                    verdict,
                    evidence_ref: Some(item.evidence_ref.clone()),
                    note: item.note.clone().unwrap_or_else(|| match verdict {
                        GateVerdict::Pass => "Evidence recorded.".to_owned(),
                        GateVerdict::UnavailableByPlatform => {
                            "Unavailable by platform — recorded finding, not a claim.".to_owned()
                        }
                        _ => "Gate evidence failed; agent tools stay disabled.".to_owned(),
                    }),
                }
            }
        })
        .collect()
}

/// T2 is claimable only when ALL seven gates pass (B14).
pub fn t2_claim_allowed(results: &[GateResult]) -> bool {
    results.len() == 7 && results.iter().all(|r| r.verdict == GateVerdict::Pass)
}

/// Refuse every T2 action unless all gates pass, naming the first
/// unpassed gate. Unavailable legs refuse `unavailable-by-platform`;
/// failed evidence refuses `blocked`.
pub fn ensure_t2_allowed(results: &[GateResult]) -> Result<(), ActuationError> {
    if t2_claim_allowed(results) {
        return Ok(());
    }
    match results.iter().find(|r| r.verdict != GateVerdict::Pass) {
        Some(r) if r.verdict == GateVerdict::UnavailableByPlatform => Err(super::unavailable(
            r.id.wire(),
            &format!(
                "gate {} is unavailable-by-platform ({})",
                r.id.wire(),
                r.note
            ),
        )),
        Some(r) if r.verdict == GateVerdict::Blocked => {
            Err(ActuationError::GateBlocked { gate: r.id.wire() })
        }
        Some(r) => Err(super::unavailable(
            r.id.wire(),
            &format!(
                "gate {} not passed ({:?}); no T2 claim",
                r.id.wire(),
                r.verdict
            ),
        )),
        None => Err(super::unavailable("g1..g7", "no gate evidence recorded")),
    }
}

/// E1/E2 legs as run in this headless environment. The pure-logic
/// probes (capability classification, E2 token estimator) run as
/// named tests under `browser`/`gate` below; the LIVE legs cannot
/// run with no webview/sidecar backend present and are recorded
/// `unavailable-by-platform`, never passes.
pub fn probe_leg_results() -> Vec<ProbeLegResult> {
    let os = std::env::consts::OS;
    let leg = |id: &str, evidence: &str, note: String| ProbeLegResult {
        id: id.to_owned(),
        state: ProbeLegState::UnavailableByPlatform,
        evidence_ref: evidence.to_owned(),
        note,
    };
    vec![
        leg(
            "e1-screenshot",
            "context7:/websites/rs_tauri tauri-2.13 (no webview screenshot API)",
            format!("no unified Tauri/Wry screenshot capture API on {os}; CSS-scale seam exists host-side (RP-U11) but no live capture ran"),
        ),
        leg(
            "e1-console",
            "eng-12a/12b (no Wry console handler; pull-probe only)",
            format!("no console capture API on {os}; agent console leg not run (preview pull-probe is T1-lite, not this leg)"),
        ),
        leg(
            "e1-a11y",
            "context7:/websites/rs_tauri (no accessibility-tree API surfaced)",
            format!("no accessibility-tree API on {os}; a11y snapshot leg not run"),
        ),
        leg(
            "e1-cdp",
            "context7:/websites/rs_tauri with_webview (Windows WebView2 only)",
            format!("CDP only via platform webview handle on Windows; no stable cross-platform CDP bridge on {os}; no CDP parity claimed"),
        ),
        leg(
            "e2-tokens",
            "test:browser::tests::e2_token_estimator_measures_dom_fixtures",
            "pure estimator harness measured fixture DOM text; live sidecar spawn not run (no sidecar Chromium shipped)".to_owned(),
        ),
    ]
}

/// The gate evidence recorded for THIS build/run: the seven ids the
/// TS checklist consumes. `g7` passes on the enforced scope policy
/// (tests under `browser`); `g1`–`g6` are recorded findings because
/// their live legs need a separate browser process that does not
/// exist here — they block any T2 action (see `ensure_t2_allowed`).
pub fn recorded_gate_evidence() -> Vec<GateEvidence> {
    let ev = |gate_id: GateId, result: &str, evidence_ref: &str, note: &str| GateEvidence {
        gate_id,
        evidence_ref: evidence_ref.to_owned(),
        result: result.to_owned(),
        note: Some(note.to_owned()),
    };
    vec![
        ev(
            GateId::G1,
            "unavailable-by-platform",
            "probe:e1-cdp",
            "closed enum + dispatcher exist host-side; no separate browser process backend shipped, live leg not run",
        ),
        ev(
            GateId::G2,
            "unavailable-by-platform",
            "probe:e1-cdp",
            "origin/action policy pure-tested (policy fixtures); no live navigation surface to recheck",
        ),
        ev(
            GateId::G3,
            "unavailable-by-platform",
            "probe:e1-cdp",
            "tab-ownership/budget pure-tested; no agent tabs or browser presence surface exists",
        ),
        ev(
            GateId::G4,
            "unavailable-by-platform",
            "probe:e2-tokens",
            "isolated/ephemeral profile is the only permitted mode by policy; no profile implementation ran",
        ),
        ev(
            GateId::G5,
            "unavailable-by-platform",
            "test:policy::tests::fixture_hidden_text_dropped_from_observation",
            "injection fixtures pass as pure policy tests (hidden-text/evil-redirect/fake-login); live observation leg unavailable",
        ),
        ev(
            GateId::G6,
            "unavailable-by-platform",
            "probe:e2-tokens",
            "sandbox/audit controls are policy tests only; no browser process to sandbox or reap",
        ),
        ev(
            GateId::G7,
            "pass",
            "test:browser::tests::g7_non_code_workspace_scope_refused",
            "dispatcher refuses non-Code scopes; no hosted-T3 action exists; no CDP parity claimed",
        ),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn g_all_seven_mirror_ts_ids_and_default_not_run() {
        let results = evaluate_gates(&[]);
        assert_eq!(results.len(), 7);
        assert!(results.iter().all(|r| r.verdict == GateVerdict::NotRun));
        assert!(!t2_claim_allowed(&results));
        let wires: Vec<&str> = GateId::ALL.iter().map(|g| g.wire()).collect();
        assert_eq!(wires, ["g1", "g2", "g3", "g4", "g5", "g6", "g7"]);
    }

    #[test]
    fn g_unavailable_leg_blocks_and_names_the_gate() {
        let results = evaluate_gates(&recorded_gate_evidence());
        assert!(!t2_claim_allowed(&results));
        let err = ensure_t2_allowed(&results).unwrap_err();
        assert!(
            matches!(&err, ActuationError::UnavailableByPlatform { context, .. } if context == "g1"),
            "{err}"
        );
        assert!(err.to_string().contains("unavailable-by-platform"));
        // g7 is the one enforced-by-construction gate (see module doc).
        assert_eq!(results[6].verdict, GateVerdict::Pass);
        assert!(
            results[..6]
                .iter()
                .all(|r| r.verdict == GateVerdict::UnavailableByPlatform)
        );
    }

    #[test]
    fn g_all_pass_synthetic_evidence_allows_but_never_claims_live() {
        let evidence: Vec<GateEvidence> = GateId::ALL
            .iter()
            .map(|id| GateEvidence {
                gate_id: *id,
                evidence_ref: format!("fixture://{}", id.wire()),
                result: "pass".to_owned(),
                note: None,
            })
            .collect();
        let results = evaluate_gates(&evidence);
        assert!(t2_claim_allowed(&results));
        assert!(ensure_t2_allowed(&results).is_ok());
        // Failed evidence never passes (mirrors TS blocked verdict):
        // with g1..g4/g6/g7 passed, the failed g5 is the first
        // unpassed gate and refuses as blocked by name.
        let mut failed_evidence = evidence.clone();
        failed_evidence[4] = GateEvidence {
            gate_id: GateId::G5,
            evidence_ref: "ci/red".into(),
            result: "fail".into(),
            note: None,
        };
        let failed = evaluate_gates(&failed_evidence);
        assert_eq!(failed[4].verdict, GateVerdict::Blocked);
        assert_eq!(
            ensure_t2_allowed(&failed).unwrap_err(),
            ActuationError::GateBlocked { gate: "g5" }
        );
    }

    #[test]
    fn e1_e2_legs_recorded_unavailable_with_evidence_never_pass() {
        let legs = probe_leg_results();
        assert_eq!(legs.len(), 5);
        let ids: Vec<&str> = legs.iter().map(|l| l.id.as_str()).collect();
        assert_eq!(
            ids,
            [
                "e1-screenshot",
                "e1-console",
                "e1-a11y",
                "e1-cdp",
                "e2-tokens"
            ]
        );
        assert!(
            legs.iter()
                .all(|l| l.state == ProbeLegState::UnavailableByPlatform)
        );
        assert!(
            legs.iter()
                .all(|l| !l.evidence_ref.is_empty() && !l.note.is_empty())
        );
        // No CDP-parity claim anywhere in the recorded findings.
        assert!(legs.iter().all(|l| !l.note.contains("parity achieved")));
    }
}
