use std::path::{Path, PathBuf};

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
    pub revision: u64,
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
    #[serde(default)]
    pub(crate) task_id: Option<String>,
    #[serde(default)]
    pub(crate) revision: u64,
}

#[derive(Default)]
pub struct CodeState {
    pub(crate) root: Option<PathBuf>,
    pub(crate) account_id: String,
    pub(crate) journal: Option<JournalPath>,
    pub(crate) active_run: Option<super::execution::Run>,
}

impl CodeState {
    pub(super) fn select_project(
        &mut self,
        data: &Path,
        account: String,
        root: PathBuf,
    ) -> Result<String, String> {
        if self.active_run.is_some() {
            return Err("Stop the current coding run before switching folders.".into());
        }
        if self.root.as_ref() != Some(&root) || self.account_id != account {
            let journal = JournalPath::new(data, &account, &root)?;
            drop(journal.open(&root)?);
            // A bad recent-project list must not prevent the folder picker from opening a project.
            let _ = super::projects::remember(data, &account, &root);
            self.root = Some(root.clone());
            self.account_id = account;
            self.journal = Some(journal);
        }
        Ok(root.to_string_lossy().into_owned())
    }

    pub(crate) fn selected_root(&self, account: &str) -> Option<PathBuf> {
        if account.is_empty() || account != self.account_id {
            return None;
        }
        self.root.clone()
    }
}

pub type CodeStore = Mutex<CodeState>;
