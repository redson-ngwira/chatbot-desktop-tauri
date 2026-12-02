use crate::code::paths::excluded;
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Read, Write},
    os::{
        fd::AsRawFd,
        unix::fs::{OpenOptionsExt, PermissionsExt},
    },
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
};
use tempfile::TempDir;

const MAX_BYTES: u64 = 48 * 1024 * 1024;
const MAX_ENTRIES: usize = 9000;

struct Budget<'a> {
    cancel: &'a AtomicBool,
    entries: usize,
    remaining: u64,
}

pub fn copy_project(root: &Path, cancel: &AtomicBool) -> Result<TempDir, String> {
    let temp = tempfile::tempdir().map_err(error)?;
    let mut budget = Budget {
        cancel,
        entries: 0,
        remaining: MAX_BYTES,
    };
    budget.copy_directory(open_directory(root).map_err(error)?, temp.path(), 0)?;
    Ok(temp)
}

impl Budget<'_> {
    fn copy_directory(&mut self, source: File, target: &Path, depth: usize) -> Result<(), String> {
        if depth > 24 {
            return Err("The project snapshot contains directories that are too deep.".into());
        }
        // Keep the parent directory open and resolve entries relative to it,
        // so a changed directory name cannot redirect a pending traversal.
        let anchor = PathBuf::from(format!("/proc/self/fd/{}", source.as_raw_fd()));
        for entry in fs::read_dir(&anchor).map_err(error)? {
            if self.cancel.load(Ordering::Relaxed) {
                return Err("Project command cancelled.".into());
            }
            self.entries += 1;
            if self.entries > MAX_ENTRIES {
                return Err(
                    "The project snapshot exceeded 9,000 entries. Open a smaller project.".into(),
                );
            }
            let entry = entry.map_err(error)?;
            let name = entry.file_name();
            let label = name.to_string_lossy();
            if excluded(&label) || label.contains(".redchats-edit-") {
                continue;
            }
            let kind = entry.file_type().map_err(error)?;
            let from = anchor.join(&name);
            let to = target.join(&name);
            if kind.is_dir() {
                let directory = open_directory(&from).map_err(error)?;
                fs::create_dir(&to).map_err(error)?;
                self.copy_directory(directory, &to, depth + 1)?;
            } else if kind.is_file() {
                self.copy_file(&from, &to)?;
            }
        }
        Ok(())
    }

    fn copy_file(&mut self, from: &Path, to: &Path) -> Result<(), String> {
        let mut input = OpenOptions::new()
            .read(true)
            .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
            .open(from)
            .map_err(error)?;
        let metadata = input.metadata().map_err(error)?;
        if !metadata.is_file() {
            return Err("A project entry changed while preparing the snapshot.".into());
        }
        let mut output = File::create(to).map_err(error)?;
        let consumed = io::copy(
            &mut Read::by_ref(&mut input).take(self.remaining + 1),
            &mut output,
        )
        .map_err(error)?;
        if consumed > self.remaining {
            return Err("The project snapshot exceeded 48 MiB. Open a smaller project.".into());
        }
        self.remaining -= consumed;
        output
            .set_permissions(fs::Permissions::from_mode(
                metadata.permissions().mode() & 0o777,
            ))
            .map_err(error)?;
        output.flush().map_err(error)
    }
}

fn open_directory(path: &Path) -> io::Result<File> {
    OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW | libc::O_DIRECTORY)
        .open(path)
}

fn error(error: io::Error) -> String {
    format!("Could not prepare the project snapshot: {error}")
}
