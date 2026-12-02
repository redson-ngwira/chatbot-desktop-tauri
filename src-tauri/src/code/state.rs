use std::{collections::HashMap, path::PathBuf};

use serde::Serialize;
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
}

pub(crate) struct StagedChange {
    pub(crate) path: String,
    pub(crate) before: Option<Vec<u8>>,
    pub(crate) after: Vec<u8>,
    pub(crate) created: bool,
    pub(crate) applied: bool,
}

#[derive(Default)]
pub struct CodeState {
    pub(crate) root: Option<PathBuf>,
    pub(crate) account_id: String,
    pub(crate) changes: HashMap<String, StagedChange>,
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
