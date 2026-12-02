use std::{
    path::PathBuf,
    sync::{Arc, atomic::AtomicBool},
};

use serde::{Deserialize, Serialize};

use super::journal::{JournalPath, Phase};
use tokio::sync::Mutex;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub path: String,
    pub directory: bool,
    pub size: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeView {
    pub id: String,
    pub path: String,
    pub before: String,
    pub after: String,
    pub created: bool,
    pub applied: bool,
    pub conflict: bool,
}

#[derive(Debug, Deserialize, Serialize)]
pub(crate) struct StagedChange {
    pub(crate) path: String,
    pub(crate) before: Option<String>,
    pub(crate) after: String,
    pub(crate) phase: Phase,
}

#[derive(Default)]
pub struct CodeState {
    pub(crate) root: Option<PathBuf>,
    pub(crate) account_id: String,
    pub(crate) journal: Option<JournalPath>,
    pub(crate) active_check: Option<Arc<AtomicBool>>,
}

impl CodeState {
    pub(crate) fn terminal_root(&self, account: &str) -> Result<PathBuf, String> {
        if account.is_empty() || account != self.account_id {
            return Err("Open a project in your account before starting a terminal.".into());
        }
        self.root
            .clone()
            .ok_or_else(|| "Open a project folder to start a terminal.".into())
    }
}

pub type CodeStore = Mutex<CodeState>;

#[derive(Clone, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum CodeEvent {
    Text { text: String },
    Done,
    Error { message: String },
}
