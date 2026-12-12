//! Model-proposed mode switch gate (`switch_mode` tool, Cursor
//! parity): the turn thread blocks here while the frontend card
//! waits for the user. Preference lives in the host settings store
//! (`modeSwitchPreference` in `settings.json`):
//! - `always-ask` (default): show the timed card every proposal.
//! - `ask-once`: ask in the first session that proposes, then
//!   switch automatically in later sessions of this process.
//! - `auto-switch`: never show the card; switch immediately.
//! Timeout (20s, matching the frontend countdown bar) resolves as
//! Skip — the agent keeps working in Code mode, mirroring Cursor.

use std::time::Duration;

use tauri::State;

use super::settings_store;
use super::state::AgentState;

/// How long the proposal card waits before resolving as Skip.
/// Mirrored by `MODE_SWITCH_COUNTDOWN_MS` in frontend
/// `ModeSwitchCard.tsx`.
pub(crate) const MODE_SWITCH_TIMEOUT_SECS: u64 = 20;

const PREFERENCE_KEY: &str = "modeSwitchPreference";
const PREF_ALWAYS_ASK: &str = "always-ask";
const PREF_ASK_ONCE: &str = "ask-once";
const PREF_AUTO_SWITCH: &str = "auto-switch";

fn preference(state: &AgentState) -> String {
    match settings_store::setting_string(state, PREFERENCE_KEY).as_deref() {
        Some(PREF_ASK_ONCE) => PREF_ASK_ONCE.to_owned(),
        Some(PREF_AUTO_SWITCH) => PREF_AUTO_SWITCH.to_owned(),
        _ => PREF_ALWAYS_ASK.to_owned(),
    }
}

/// Block the calling (turn) thread for the user's decision.
/// Returns `Ok(true)` = switch, `Ok(false)` = skip/timeout.
pub(crate) fn decide_via_gate(state: &AgentState, session_id: &str) -> Result<bool, String> {
    match preference(state).as_str() {
        PREF_AUTO_SWITCH => return Ok(true),
        PREF_ASK_ONCE => {
            let mut asked = state.lock_mode_switch_asked()?;
            if asked.contains(session_id) {
                return Ok(true);
            }
            asked.insert(session_id.to_owned());
        }
        _ => {}
    }
    let (tx, rx) = std::sync::mpsc::channel::<bool>();
    state.lock_mode_switch_pending()?.insert(session_id.to_owned(), tx);
    let outcome = rx.recv_timeout(Duration::from_secs(MODE_SWITCH_TIMEOUT_SECS));
    let _ = state.lock_mode_switch_pending().map(|mut pending| {
        pending.remove(session_id);
    });
    match outcome {
        Ok(decision) => Ok(decision),
        // Timeout or a dropped sender (decide raced us): skip.
        Err(_) => Ok(false),
    }
}

/// `agent_decide_mode_switch`: resolve the pending proposal for a
/// session. Returns whether a proposal was pending.
#[tauri::command]
pub fn agent_decide_mode_switch(
    state: State<'_, AgentState>,
    session_id: String,
    decision: String,
) -> Result<bool, String> {
    let sender = state.lock_mode_switch_pending()?.remove(&session_id);
    match sender {
        Some(sender) => {
            let _ = sender.send(decision == "switch");
            Ok(true)
        }
        None => Ok(false),
    }
}

/// `agent_mode_switch_preference_get`: current preference wire value.
#[tauri::command]
pub fn agent_mode_switch_preference_get(state: State<'_, AgentState>) -> String {
    preference(state.inner())
}

/// `agent_mode_switch_preference_set`: persist the preference.
#[tauri::command]
pub fn agent_mode_switch_preference_set(
    state: State<'_, AgentState>,
    preference: String,
) -> Result<String, String> {
    let preference = match preference.as_str() {
        PREF_ASK_ONCE => PREF_ASK_ONCE,
        PREF_AUTO_SWITCH => PREF_AUTO_SWITCH,
        _ => PREF_ALWAYS_ASK,
    };
    settings_store::write_setting_string(state.inner(), PREFERENCE_KEY, preference)?;
    Ok(preference.to_owned())
}
