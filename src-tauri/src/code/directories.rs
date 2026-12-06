use std::{fs, io::ErrorKind, path::Path};

use super::paths::resolve;

pub(super) fn create(root: &Path, relative: &str) -> Result<String, String> {
    let path = resolve(root, relative)?;
    match fs::create_dir(&path) {
        Ok(()) => Ok(format!("Created directory {relative}.")),
        Err(error) if error.kind() == ErrorKind::AlreadyExists && path.is_dir() => {
            Ok(format!("Directory {relative} already exists."))
        }
        Err(error) if error.kind() == ErrorKind::NotFound => {
            Err("Create the parent directory first.".into())
        }
        Err(error) => Err(format!("Could not create directory: {error}")),
    }
}
