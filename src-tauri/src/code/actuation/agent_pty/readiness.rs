//! Readiness assessment + dev-server candidate helpers (RP-U12).

use super::{AGENT_PTY_IDLE_MS, AgentPtyReadiness, ReadinessReason};

/// Pure readiness assessment (eng-11): `Some(status)` is the ONLY
/// exit evidence (a real `try_wait`); prompt-tail or silence is
/// `inferred_idle`, an exceeded caller deadline is `timeout`.
pub fn assess_readiness(
    exited: Option<Option<i32>>,
    tail: &str,
    prompt_marker: Option<&str>,
    idle_ms: u64,
    deadline_exceeded: bool,
) -> AgentPtyReadiness {
    if let Some(code) = exited {
        return AgentPtyReadiness::Exited { exit_code: code };
    }
    if let Some(marker) = prompt_marker
        && tail.contains(marker)
    {
        return AgentPtyReadiness::Ready {
            reason: ReadinessReason::InferredIdle,
        };
    }
    if idle_ms >= AGENT_PTY_IDLE_MS {
        return AgentPtyReadiness::Ready {
            reason: ReadinessReason::InferredIdle,
        };
    }
    if deadline_exceeded {
        return AgentPtyReadiness::Ready {
            reason: ReadinessReason::Timeout,
        };
    }
    AgentPtyReadiness::Busy
}

/// Dev-server URL candidates named in PTY output (eng-11: parsed
/// candidates are NOT readiness — confirm by probe before use).
pub fn dev_server_url_candidates(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for host in ["localhost", "127.0.0.1", "[::1]"] {
        let mut rest = text;
        while let Some(idx) = rest.find(host) {
            let after = &rest[idx + host.len()..];
            if let Some(digits) = after.strip_prefix(':') {
                let port: String = digits.chars().take_while(|c| c.is_ascii_digit()).collect();
                if !port.is_empty() {
                    let url = format!("http://{host}:{port}");
                    if !out.contains(&url) {
                        out.push(url);
                    }
                }
            }
            rest = &rest[idx + host.len()..];
        }
    }
    out
}

/// Confirm a candidate by an injected probe (TCP/HTTP + liveness
/// upstream); only a probed URL may feed the browser preview.
pub fn confirm_dev_server_url(candidate: &str, probe: &dyn Fn(&str) -> bool) -> Option<String> {
    if probe(candidate) {
        Some(candidate.to_owned())
    } else {
        None
    }
}
