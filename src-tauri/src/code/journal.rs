use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fs::{self, File, OpenOptions},
    io::{ErrorKind, Read},
    path::{Path, PathBuf},
};

use super::{
    paths::{atomic_write_private, resolve, snapshot},
    state::StagedChange,
};

const VERSION: u32 = 1;
const MAX_HISTORY_BYTES: u64 = 12 * 1024 * 1024;
pub const MAX_RECORDS: usize = 120;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Phase {
    Proposed,
    Applying,
    Applied,
    Undoing,
    Conflict,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct EditJournal {
    version: u32,
    pub(crate) edits: BTreeMap<String, StagedChange>,
}

#[derive(Clone)]
pub struct JournalPath {
    records: PathBuf,
    lock: PathBuf,
}

impl JournalPath {
    pub fn new(data: &Path, account: &str, root: &Path) -> Result<Self, String> {
        let root = root
            .to_str()
            .ok_or("This folder path is not valid UTF-8.")?;
        let name = digest(&format!("{account}\0{root}"));
        let directory = data.join("code-review");
        fs::create_dir_all(&directory).map_err(storage_error)?;
        Ok(Self {
            records: directory.join(format!("{name}.json")),
            lock: directory.join(format!("{}.lock", digest(root))),
        })
    }

    pub fn open(&self, root: &Path) -> Result<JournalTransaction, String> {
        let guard = OpenOptions::new()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .open(&self.lock)
            .map_err(storage_error)?;
        guard.lock().map_err(storage_error)?;
        let data = match File::open(&self.records) {
            Ok(file) => {
                let mut bytes = Vec::new();
                file.take(MAX_HISTORY_BYTES + 1)
                    .read_to_end(&mut bytes)
                    .map_err(storage_error)?;
                if bytes.len() as u64 > MAX_HISTORY_BYTES {
                    return Err("Review history exceeds the supported size.".into());
                }
                serde_json::from_slice::<EditJournal>(&bytes).map_err(storage_error)?
            }
            Err(error) if error.kind() == ErrorKind::NotFound => EditJournal {
                version: VERSION,
                edits: BTreeMap::new(),
            },
            Err(error) => return Err(storage_error(error)),
        };
        if data.version != VERSION {
            return Err(
                "This version of Redchats cannot read the project's review history.".into(),
            );
        }
        let mut tx = JournalTransaction {
            path: self.records.clone(),
            _guard: guard,
            data,
        };
        if tx.reconcile(root) {
            tx.save()?;
        }
        Ok(tx)
    }
}

pub struct JournalTransaction {
    path: PathBuf,
    _guard: File,
    pub(crate) data: EditJournal,
}

impl JournalTransaction {
    pub fn save(&self) -> Result<(), String> {
        let bytes = serde_json::to_vec(&self.data).map_err(storage_error)?;
        if bytes.len() as u64 > MAX_HISTORY_BYTES {
            return Err(
                "Review history is full. Remove an undo record before adding another edit.".into(),
            );
        }
        atomic_write_private(&self.path, &bytes).map_err(storage_error)
    }

    fn reconcile(&mut self, root: &Path) -> bool {
        let mut changed = false;
        self.data.edits.retain(|_, edit| {
            if !matches!(edit.phase, Phase::Applying | Phase::Undoing) {
                return true;
            }
            changed = true;
            let disk = resolve(root, &edit.path).and_then(|path| snapshot(&path));
            match disk {
                Ok(bytes) if bytes.as_deref() == Some(edit.after.as_bytes()) => {
                    edit.phase = Phase::Applied;
                    true
                }
                Ok(bytes) if bytes.as_deref() == edit.before.as_deref().map(str::as_bytes) => {
                    if edit.phase == Phase::Undoing {
                        return false;
                    }
                    edit.phase = Phase::Proposed;
                    true
                }
                _ => {
                    edit.phase = Phase::Conflict;
                    true
                }
            }
        });
        changed
    }
}

fn digest(value: &str) -> String {
    let key = Sha256::digest(value.as_bytes());
    key.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn storage_error(error: impl std::fmt::Display) -> String {
    format!("Could not open or save Code review history: {error}")
}
