use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};

use tokio::sync::{Mutex, OnceCell};

use crate::cookies::CookieJar;

pub(crate) struct ActiveRequest {
    pub(crate) cancelled: Arc<AtomicBool>,
    pub(crate) task: Option<tauri::async_runtime::JoinHandle<()>>,
}

impl ActiveRequest {
    pub(crate) fn new(cancelled: Arc<AtomicBool>) -> Self {
        Self {
            cancelled,
            task: None,
        }
    }

    pub(crate) fn cancel(&mut self) {
        self.cancelled.store(true, Ordering::Relaxed);
        if let Some(task) = self.task.take() {
            task.abort();
        }
    }
}

#[derive(Clone)]
pub struct AppState {
    pub(crate) client: reqwest::Client,
    pub(crate) backend: String,
    pub(crate) session: OnceCell<(CookieJar, PathBuf)>,
    pub(crate) active: Arc<Mutex<HashMap<String, ActiveRequest>>>,
}

const DEFAULT_ORIGIN: &str = "https://redchat-api.onrender.com";

/// Accept a full URL, a bare host, or a misconfigured value and reduce it to
/// the origin the proxy needs. A bad value falls back to the deployed API.
fn normalize_origin(value: &str) -> String {
    let trimmed = value
        .trim()
        .trim_matches(|character| character == '"' || character == '\'')
        .trim();
    if trimmed.is_empty() {
        return DEFAULT_ORIGIN.to_string();
    }
    let candidate = if trimmed.contains("://") {
        trimmed.to_string()
    } else {
        format!("https://{trimmed}")
    };
    match reqwest::Url::parse(&candidate) {
        Ok(url) if matches!(url.scheme(), "http" | "https") && url.host_str().is_some() => {
            let origin = url.origin().ascii_serialization();
            if valid_origin(&origin) {
                origin
            } else {
                DEFAULT_ORIGIN.to_string()
            }
        }
        _ => DEFAULT_ORIGIN.to_string(),
    }
}

impl AppState {
    pub fn new() -> Self {
        let backend = std::env::var("REDCHATS_API_ORIGIN")
            .map(|value| normalize_origin(&value))
            .unwrap_or_else(|_| DEFAULT_ORIGIN.to_string());
        Self {
            // Never follow redirects so a session cookie cannot leak to
            // another host. Bound connection setup, not streamed responses.
            client: reqwest::Client::builder()
                .user_agent(concat!(
                    "redchats-desktop-tauri/",
                    env!("CARGO_PKG_VERSION")
                ))
                .redirect(reqwest::redirect::Policy::none())
                .connect_timeout(std::time::Duration::from_secs(10))
                .build()
                .expect("HTTP client configuration"),
            backend,
            session: OnceCell::new(),
            active: Arc::new(Mutex::new(HashMap::new())),
        }
    }
}

fn valid_origin(origin: &str) -> bool {
    match reqwest::Url::parse(origin) {
        Ok(url) => {
            if !matches!(url.scheme(), "http" | "https")
                || url.path() != "/"
                || !url.username().is_empty()
                || url.password().is_some()
                || url.query().is_some()
                || url.fragment().is_some()
            {
                return false;
            }
            // Production build: only the deployed HTTPS backend is accepted.
            url.scheme() == "https"
        }
        Err(_) => false,
    }
}

pub(crate) fn check_origin(origin: &str) -> Result<(), String> {
    if valid_origin(origin) {
        Ok(())
    } else {
        Err("REDCHATS_API_ORIGIN must be an HTTP(S) origin without a path or credentials.".into())
    }
}

pub(crate) fn check_path(path: &str) -> Result<(), String> {
    if (!path.starts_with("/api/") && path != "/api")
        || path.split('/').any(|part| part == "." || part == "..")
    {
        return Err("Unsupported API path.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_backend_origin() {
        assert_eq!(normalize_origin(""), DEFAULT_ORIGIN);
        assert_eq!(normalize_origin("not a url"), DEFAULT_ORIGIN);
        assert_eq!(
            normalize_origin("https://redchat-api.onrender.com/api/graphql"),
            "https://redchat-api.onrender.com"
        );
        assert_eq!(
            normalize_origin("  redchat-api.onrender.com  "),
            "https://redchat-api.onrender.com"
        );
        assert!(check_origin(&normalize_origin("https://redchat-api.onrender.com")).is_ok());
    }
}
