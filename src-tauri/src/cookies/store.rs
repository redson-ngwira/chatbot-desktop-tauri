use std::collections::HashMap;

use reqwest::header::HeaderMap;

use super::{
    CookieJar,
    model::{StoredCookie, key, now_ms, path_matches},
};

pub async fn load(path: &std::path::PathBuf) -> CookieJar {
    let values = tokio::fs::read_to_string(path)
        .await
        .ok()
        .and_then(|text| serde_json::from_str::<HashMap<String, StoredCookie>>(&text).ok())
        .unwrap_or_default();
    let now = now_ms();
    let values: HashMap<_, _> = values
        .into_iter()
        .filter(|(_, cookie)| cookie.expires_at.is_none_or(|expires| expires > now))
        .collect();
    std::sync::Arc::new(tokio::sync::Mutex::new(values))
}

/// Hold the jar lock for the whole write so two concurrent responses cannot
/// persist snapshots out of order and lose a fresh session cookie.
pub async fn save(jar: &CookieJar, path: &std::path::PathBuf) {
    let mut values = jar.lock().await;
    let now = now_ms();
    values.retain(|_, cookie| cookie.expires_at.is_none_or(|expires| expires > now));
    let text = serde_json::to_string(&*values).unwrap_or_else(|_| "{}".to_string());
    if let Some(parent) = path.parent() {
        let _ = tokio::fs::create_dir_all(parent).await;
    }
    let _ = tokio::fs::write(path, text).await;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = tokio::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600)).await;
    }
}

/// Store response cookies with their scope and expiry. The Go API remains
/// responsible for enforcing those attributes.
pub async fn apply(jar: &CookieJar, headers: &HeaderMap) {
    let now = now_ms();
    let mut values = jar.lock().await;
    for header in headers.get_all(reqwest::header::SET_COOKIE).iter() {
        let Ok(text) = header.to_str() else {
            continue;
        };
        let (pair, attributes) = text.split_once(';').unwrap_or((text, ""));
        let Some((name, value)) = pair.trim().split_once('=') else {
            continue;
        };
        let name = name.trim();
        if name.is_empty() {
            continue;
        }

        let (cookie_path, max_age, expires) = parse_attributes(attributes);
        let entry_key = key(&cookie_path, name);
        let expires_at = match max_age {
            Some(seconds) if seconds <= 0 => {
                values.remove(&entry_key);
                continue;
            }
            Some(seconds) => Some(now.saturating_add((seconds as u64).saturating_mul(1000))),
            None => expires,
        };
        values.insert(
            entry_key,
            StoredCookie {
                name: name.to_string(),
                value: value.trim().trim_matches('"').to_string(),
                path: cookie_path,
                expires_at,
            },
        );
    }
}

fn parse_attributes(attributes: &str) -> (String, Option<i64>, Option<u64>) {
    let mut path = "/".to_string();
    let mut max_age = None;
    let mut expires = None;
    for attribute in attributes.split(';') {
        let attribute = attribute.trim();
        let Some((field, value)) = attribute.split_once('=') else {
            continue;
        };
        match field.trim().to_ascii_lowercase().as_str() {
            "path" => path = value.trim().to_string(),
            "max-age" => max_age = value.trim().parse::<i64>().ok(),
            "expires" => {
                if let Ok(date) = httpdate::parse_http_date(value.trim()) {
                    expires = date
                        .duration_since(std::time::UNIX_EPOCH)
                        .ok()
                        .map(|elapsed| elapsed.as_millis() as u64);
                }
            }
            _ => {}
        }
    }
    (path, max_age, expires)
}

pub async fn header(jar: &CookieJar, request_path: &str) -> Option<String> {
    let mut values = jar.lock().await;
    let now = now_ms();
    values.retain(|_, cookie| cookie.expires_at.is_none_or(|expires| expires > now));
    let mut pairs = values
        .values()
        .filter(|cookie| path_matches(&cookie.path, request_path))
        .map(|cookie| format!("{}={}", cookie.name, cookie.value))
        .collect::<Vec<_>>();
    pairs.sort();
    if pairs.is_empty() {
        None
    } else {
        Some(pairs.join("; "))
    }
}
