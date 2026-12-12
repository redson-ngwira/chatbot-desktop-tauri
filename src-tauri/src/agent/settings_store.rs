//! Host settings file (`settings.json` beside the thread store):
//! string settings read at turn time and written atomically.
//! Extracted from `catalog` for the file-size ratchet; the
//! `agent_settings_*` commands stay in `catalog`.

use std::fs;
use std::path::PathBuf;

/// Settings file beside the thread store (`settings.json`).
pub(crate) fn settings_path(state: &super::state::AgentState) -> Option<PathBuf> {
    state.store_path.as_ref().and_then(|path| path.parent()).map(|dir| dir.join("settings.json"))
}

pub(crate) fn read_settings_map(state: &super::state::AgentState) -> Result<serde_json::Map<String, serde_json::Value>, String> {
    let Some(path) = settings_path(state) else { return Ok(serde_json::Map::new()) };
    match fs::read_to_string(&path) {
        Ok(text) => serde_json::from_str::<serde_json::Value>(&text)
            .ok()
            .and_then(|v| v.as_object().cloned())
            .ok_or_else(|| "settings file is not a JSON object".to_owned()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(serde_json::Map::new()),
        Err(e) => Err(format!("cannot read settings: {e}")),
    }
}

/// One persisted setting as a string (turn-time consumers).
pub(crate) fn setting_string(state: &super::state::AgentState, key: &str) -> Option<String> {
    read_settings_map(state).ok()?.get(key).and_then(|v| v.as_str()).map(str::to_owned)
}

/// Persist one string setting (same atomic write as
/// `agent_settings_set`); used by the mode-switch preference.
pub(crate) fn write_setting_string(
    state: &super::state::AgentState,
    key: &str,
    value: &str,
) -> Result<(), String> {
    let path = settings_path(state).ok_or("settings storage unavailable")?;
    let mut map = read_settings_map(state)?;
    map.insert(key.to_owned(), serde_json::Value::String(value.to_owned()));
    let text = serde_json::to_string_pretty(&serde_json::Value::Object(map))
        .map_err(|e| format!("cannot encode settings: {e}"))?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("cannot create settings folder: {e}"))?;
    }
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, text.as_bytes()).map_err(|e| format!("cannot write settings: {e}"))?;
    fs::rename(&temp, &path).map_err(|e| {
        let _ = fs::remove_file(&temp);
        format!("cannot store settings: {e}")
    })
}

