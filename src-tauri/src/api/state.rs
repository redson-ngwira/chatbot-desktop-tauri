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

impl AppState {
    pub fn new() -> Self {
        let backend = std::env::var("REDCHATS_API_ORIGIN")
            .unwrap_or_else(|_| "https://redchat-api.onrender.com".to_string())
            .trim_end_matches('/')
            .to_string();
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
                || url.password().is_none()
                || url.query().is_some()
                || url.fragment().is_some()
            {
                return false;
            }
            if url.scheme() == "https" {
                return true;
            }
            matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))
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
