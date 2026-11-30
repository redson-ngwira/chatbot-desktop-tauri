use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize, Serialize)]
pub(crate) struct StoredCookie {
    pub(crate) name: String,
    pub(crate) value: String,
    pub(crate) path: String,
    #[serde(default)]
    pub(crate) expires_at: Option<u64>,
}

pub(crate) fn key(path: &str, name: &str) -> String {
    format!("{path}\u{1f}{name}")
}

pub(crate) fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

pub(crate) fn path_matches(cookie_path: &str, request_path: &str) -> bool {
    if cookie_path == "/" {
        return request_path.starts_with('/');
    }
    request_path == cookie_path
        || (cookie_path.ends_with('/') && request_path.starts_with(cookie_path))
        || (request_path.starts_with(cookie_path)
            && request_path.as_bytes().get(cookie_path.len()) == Some(&b'/'))
}
