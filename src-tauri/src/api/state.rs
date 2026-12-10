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
    /// RP-A9 exposure source for `api_origin_info`: `"env"` when
    /// `REDCHATS_API_ORIGIN` supplied the backend, else `"default"`.
    /// Recorded once at startup (the decision point), never re-read
    /// from the environment per command.
    pub(crate) origin_source: &'static str,
    pub(crate) session: OnceCell<(CookieJar, PathBuf)>,
    pub(crate) active: Arc<Mutex<HashMap<String, ActiveRequest>>>,
    pub(crate) model_context: Arc<Mutex<crate::agent::model_context::ModelContextCache>>,
}

const DEFAULT_ORIGIN: &str = "https://redchat-api.onrender.com";

/// Named startup diagnostic for a present-but-invalid
/// `REDCHATS_API_ORIGIN` (RP-A9). The offending value is deliberately
/// not echoed: a misconfiguration may embed credentials.
fn invalid_origin(message: &str) -> String {
    format!(
        "REDCHATS_API_ORIGIN is invalid ({message}); unset REDCHATS_API_ORIGIN \
         to use the default backend, or set it to an HTTPS host/URL"
    )
}

/// Accept a full URL or a bare host and reduce it to the origin the
/// proxy needs (path/credentials/query are dropped by origin
/// serialisation, as before). A present-but-invalid value is an
/// error — never a silent fallback (RP-A9); the default applies only
/// when the variable is unset (see [`backend_from_env`]).
fn normalize_origin(value: &str) -> Result<String, String> {
    let trimmed = value
        .trim()
        .trim_matches(|character| character == '"' || character == '\'')
        .trim();
    if trimmed.is_empty() {
        return Err(invalid_origin("present but empty"));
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
                Ok(origin)
            } else {
                Err(invalid_origin("not an HTTPS origin"))
            }
        }
        _ => Err(invalid_origin("unparseable as an HTTP(S) URL or bare host")),
    }
}

/// Startup origin decision (RP-A9), pure over the env observation:
/// unset (`None`) is the only path to [`DEFAULT_ORIGIN`]; any present
/// value must normalise or the startup refusal names the variable.
fn backend_from_env(value: Option<String>) -> Result<(String, &'static str), String> {
    match value {
        None => Ok((DEFAULT_ORIGIN.to_string(), "default")),
        Some(value) => Ok((normalize_origin(&value)?, "env")),
    }
}

fn backend_origin() -> Result<(String, &'static str), String> {
    match std::env::var("REDCHATS_API_ORIGIN") {
        Ok(value) => backend_from_env(Some(value)),
        Err(std::env::VarError::NotPresent) => backend_from_env(None),
        Err(std::env::VarError::NotUnicode(_)) => Err(invalid_origin("not valid UTF-8")),
    }
}

impl AppState {
    /// Startup constructor (RP-A9): a present-but-invalid
    /// `REDCHATS_API_ORIGIN` refuses with the named diagnostic
    /// instead of silently falling back to the deployed API.
    pub(crate) fn try_new() -> Result<Self, String> {
        let (backend, origin_source) = backend_origin()?;
        let client = reqwest::Client::builder()
            // Never follow redirects so a session cookie cannot leak to
            // another host. Bound connection setup, not streamed responses.
            .user_agent(concat!(
                "redchats-desktop-tauri/",
                env!("CARGO_PKG_VERSION")
            ))
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(std::time::Duration::from_secs(10))
            .build()
            .map_err(|error| format!("HTTP client configuration: {error}"))?;
        Ok(Self {
            client,
            backend,
            origin_source,
            session: OnceCell::new(),
            active: Arc::new(Mutex::new(HashMap::new())),
            model_context: Arc::default(),
        })
    }

    /// Production constructor: startup refuses loudly (panic naming
    /// `REDCHATS_API_ORIGIN`) on a present-but-invalid value.
    pub fn new() -> Self {
        Self::try_new().expect("REDCHATS_API_ORIGIN configuration refused at startup")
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
    fn normalizes_present_backend_origin() {
        assert_eq!(
            normalize_origin("https://redchat-api.onrender.com/api/graphql").unwrap(),
            "https://redchat-api.onrender.com"
        );
        assert_eq!(
            normalize_origin("  redchat-api.onrender.com  ").unwrap(),
            "https://redchat-api.onrender.com"
        );
        assert!(
            check_origin(&normalize_origin("https://redchat-api.onrender.com").unwrap()).is_ok()
        );
    }

    #[test]
    fn unset_uses_default_but_present_invalid_refuses_loudly() {
        // RP-A9: the default applies only when unset.
        assert_eq!(
            backend_from_env(None).unwrap(),
            (DEFAULT_ORIGIN.to_string(), "default")
        );
        for bad in [
            "",
            "   ",
            "not a url",
            "http://redchat-api.onrender.com",
            "ftp://example.com",
        ] {
            let err = backend_from_env(Some(bad.to_owned())).unwrap_err();
            assert!(err.contains("REDCHATS_API_ORIGIN"), "{bad:?}: {err}");
        }
        assert_eq!(
            backend_from_env(Some("redchat-api.onrender.com".to_owned())).unwrap(),
            (DEFAULT_ORIGIN.to_string(), "env")
        );
    }

    #[test]
    fn try_new_refuses_invalid_env_and_reports_source() {
        // This single test owns the process env observation: no other
        // test in this binary reads REDCHATS_API_ORIGIN or builds
        // AppState (`AppState::new` is called only from `run()`), and
        // this test is sequential within itself (edition-2024
        // `set_var`/`remove_var` are unsafe).
        unsafe { std::env::remove_var("REDCHATS_API_ORIGIN") };
        let unset = AppState::try_new().map(|s| (s.backend, s.origin_source));

        unsafe { std::env::set_var("REDCHATS_API_ORIGIN", "not a url") };
        let invalid = match AppState::try_new() {
            Ok(_) => String::new(),
            Err(error) => error,
        };

        unsafe { std::env::set_var("REDCHATS_API_ORIGIN", "redchat-api.onrender.com") };
        let from_env = AppState::try_new().map(|s| (s.backend, s.origin_source));
        unsafe { std::env::remove_var("REDCHATS_API_ORIGIN") };

        assert_eq!(unset.unwrap(), (DEFAULT_ORIGIN.to_string(), "default"));
        assert!(
            invalid.contains("REDCHATS_API_ORIGIN"),
            "startup refusal must name the variable: {invalid}"
        );
        assert_eq!(from_env.unwrap(), (DEFAULT_ORIGIN.to_string(), "env"));
    }
}
