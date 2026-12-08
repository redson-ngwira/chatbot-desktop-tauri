//! startup_config — build the [`SessionService`] a host server serves.
//!
//! With a `store_path` that exists, the persisted thread store is
//! loaded with `redchats-thread-store`, adopted into an
//! `EngineState`, and wrapped via
//! [`SessionService::from_engine`]. Without a path (or with a path
//! that does not exist yet) the service starts empty, mirroring the
//! store loader's missing-file-is-empty rule.

use std::path::PathBuf;

use redchats_agent_core::session::SessionService;
use redchats_state::EngineState;

/// Where the host server finds its persisted threads, if anywhere.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct StartupConfig {
    pub store_path: Option<PathBuf>,
}

impl StartupConfig {
    pub fn new(store_path: Option<PathBuf>) -> Self {
        Self { store_path }
    }

    /// A config pointing at one store file.
    pub fn with_store_path(path: impl Into<PathBuf>) -> Self {
        Self {
            store_path: Some(path.into()),
        }
    }
}

/// Load the service for `config`, falling back to an empty service
/// when the store cannot be read. Prefer [`try_load_service`] where
/// the failure must be visible.
pub fn load_service(config: &StartupConfig) -> SessionService {
    try_load_service(config).unwrap_or_else(|_| SessionService::from_engine(EngineState::new()))
}

/// Load the service for `config`, reporting store failures.
///
/// # Errors
/// The [`redchats_thread_store::ThreadStoreError`] from loading an
/// existing `store_path` (unreadable, unparsable, wrong version). A
/// missing path or a path that does not exist yet is an empty
/// service, not an error.
pub fn try_load_service(
    config: &StartupConfig,
) -> Result<SessionService, redchats_thread_store::ThreadStoreError> {
    match &config.store_path {
        Some(path) if path.exists() => {
            let file = redchats_thread_store::load(path)?;
            Ok(SessionService::from_engine(EngineState::from_thread_store(
                file,
            )))
        }
        _ => Ok(SessionService::from_engine(EngineState::new())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_path_and_missing_path_start_empty() {
        assert!(load_service(&StartupConfig::default()).list().is_empty());
        let missing = StartupConfig::with_store_path("/nonexistent-host-store/x.json");
        assert!(load_service(&missing).list().is_empty());
        assert!(try_load_service(&missing).unwrap().list().is_empty());
    }

    #[test]
    fn existing_store_is_loaded_through_the_engine() {
        let dir = std::env::temp_dir().join(format!(
            "redchats-host-startup-{}-{}",
            std::process::id(),
            "loaded"
        ));
        let path = dir.join("threads.json");
        let seed = redchats_thread_store::ThreadStoreFile {
            version: redchats_thread_store::STORE_VERSION,
            threads: vec![redchats_thread_store::ThreadRecord::new(
                "new-chat-7",
                "Seeded",
                "2h",
            )],
        };
        redchats_thread_store::save(&path, &seed).unwrap();

        let service = load_service(&StartupConfig::with_store_path(&path));
        let listed = service.list();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].id, "new-chat-7");
        assert_eq!(listed[0].title, "Seeded");

        let _ = std::fs::remove_dir_all(&dir);
    }
}
