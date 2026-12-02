use crate::code::paths::excluded;
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Read, Write},
    os::unix::fs::PermissionsExt,
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
};
use tempfile::TempDir;

const MAX_BYTES: u64 = 48 * 1024 * 1024;
const MAX_ENTRIES: usize = 9000;

fn check_cancel(cancel: &AtomicBool) -> Result<(), String> {
    if cancel.load(Ordering::Relaxed) {
        Err("Project check cancelled.".into())
    } else {
        Ok(())
    }
}

pub fn copy_project(root: &Path, cancel: &AtomicBool) -> Result<TempDir, String> {
    let temp = tempfile::tempdir().map_err(error)?;
    let mut stack = vec![(root.to_path_buf(), temp.path().to_path_buf(), 0)];
    let mut entries = 0;
    let mut remaining = MAX_BYTES;
    while let Some((source, target, depth)) = stack.pop() {
        check_cancel(cancel)?;
        for entry in fs::read_dir(source).map_err(error)? {
            check_cancel(cancel)?;
            entries += 1;
            if entries > MAX_ENTRIES {
                return Err(
                    "Project check snapshot exceeded 9,000 entries. Open a smaller project.".into(),
                );
            }
            let entry = entry.map_err(error)?;
            let name = entry.file_name();
            if excluded(&name.to_string_lossy())
                || name.to_string_lossy().contains(".redchats-edit-")
            {
                continue;
            }
            let kind = entry.file_type().map_err(error)?;
            let destination = target.join(&name);
            if kind.is_dir() {
                if depth >= 24 {
                    return Err(
                        "Project check snapshot contains directories that are too deep.".into(),
                    );
                }
                fs::create_dir(&destination).map_err(error)?;
                stack.push((entry.path(), destination, depth + 1));
            } else if kind.is_file() {
                let mut input = open_file(&entry.path()).map_err(error)?;
                let metadata = input.metadata().map_err(error)?;
                if !metadata.is_file() {
                    return Err("A project entry changed while preparing the snapshot.".into());
                }
                let mut output = File::create(destination).map_err(error)?;
                let consumed = io::copy(
                    &mut Read::by_ref(&mut input).take(remaining + 1),
                    &mut output,
                )
                .map_err(error)?;
                if consumed > remaining {
                    return Err(
                        "Project check snapshot exceeded 48 MiB. Open a smaller project.".into(),
                    );
                }
                remaining -= consumed;
                output
                    .set_permissions(fs::Permissions::from_mode(
                        metadata.permissions().mode() & 0o777,
                    ))
                    .map_err(error)?;
                output.flush().map_err(error)?;
            }
        }
    }
    Ok(temp)
}

fn open_file(path: &PathBuf) -> io::Result<File> {
    use std::os::unix::fs::OpenOptionsExt;
    OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
        .open(path)
}

fn error(error: io::Error) -> String {
    format!("Could not prepare the project check snapshot: {error}")
}
