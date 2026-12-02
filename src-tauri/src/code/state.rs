use std::path::PathBuf;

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
    pub(crate) active_run: Option<super::execution::Run>,
}

impl CodeState {
    pub(crate) fn selected_root(&self, account: &str) -> Option<PathBuf> {
        if account.is_empty() || account != self.account_id {
            return None;
        }
        self.root.clone()
    }
}

pub type CodeStore = Mutex<CodeState>;
