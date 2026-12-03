use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Component, Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use super::state::CodeState;

pub(crate) const MAX_FILE_BYTES: usize = 64 * 1024;
const MAX_PATH_BYTES: usize = 1024;
const MAX_DEPTH: usize = 32;
const BLOCKED: &[&str] = &[
    ".git",
    ".svn",
    ".hg",
    ".ssh",
    ".aws",
    ".config",
    "node_modules",
    "target",
    "dist",
    "build",
    ".next",
    "vendor",
    "__pycache__",
    "id_rsa",
    "id_ed25519",
    "credentials",
    "service-account",
];

pub(crate) fn excluded(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    BLOCKED.iter().any(|part| lower.contains(part))
        || (lower.starts_with('.') && lower != ".env.example")
        || lower.ends_with(".pem")
        || lower.ends_with(".key")
        || lower.ends_with(".p12")
}

pub(crate) fn resolve(root: &Path, relative: &str) -> Result<PathBuf, String> {
    if relative.is_empty() || relative.len() > MAX_PATH_BYTES || Path::new(relative).is_absolute() {
        return Err("Choose a relative path inside the project.".into());
    }
    let mut target = root.to_path_buf();
    for component in Path::new(relative).components() {
        let Component::Normal(name) = component else {
            return Err("Choose a relative path inside the project.".into());
        };
        let text = name.to_string_lossy();
        if excluded(&text) {
            return Err("This path is not available for Code.".into());
        }
        target.push(name);
        if let Ok(meta) = fs::symlink_metadata(&target) {
            if meta.file_type().is_symlink() {
                return Err("Symlinks are not available in Code.".into());
            }
        }
    }
    if Path::new(relative).components().count() > MAX_DEPTH {
        return Err("This path is too deep.".into());
    }
    Ok(target)
}

pub(crate) fn root_of(state: &CodeState) -> Result<&Path, String> {
    state
        .root
        .as_deref()
        .ok_or_else(|| "Open a project folder first.".to_string())
}

pub(crate) fn snapshot(path: &Path) -> Result<Option<Vec<u8>>, String> {
    match fs::symlink_metadata(path) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.to_string()),
        Ok(meta) if !meta.is_file() => return Err("Choose a regular file.".into()),
        Ok(meta) if meta.len() > MAX_FILE_BYTES as u64 => {
            return Err("This file is too large for Code (64 KiB limit).".into());
        }
        Ok(_) => {}
    }
    let mut bytes = Vec::new();
    File::open(path)
        .and_then(|file| {
            file.take((MAX_FILE_BYTES + 1) as u64)
                .read_to_end(&mut bytes)
        })
        .map_err(|error| error.to_string())?;
    if bytes.len() > MAX_FILE_BYTES {
        return Err("This file is too large for Code (64 KiB limit).".into());
    }
    Ok(Some(bytes))
}

pub(crate) fn text(bytes: &[u8]) -> Result<String, String> {
    std::str::from_utf8(bytes)
        .map(str::to_string)
        .map_err(|_| "This file is not UTF-8 text.".into())
}

pub(crate) fn id() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    format!("edit-{nanos}")
}

pub(crate) fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    write_bytes(path, bytes, false)
}

pub(crate) fn atomic_write_private(path: &Path, bytes: &[u8]) -> Result<(), String> {
    write_bytes(path, bytes, true)
}

fn write_bytes(path: &Path, bytes: &[u8], private: bool) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let temporary = path.with_extension(format!("redchats-edit-{}", id()));
    let mut options = OpenOptions::new();
    options.create_new(true).write(true);
    #[cfg(unix)]
    if private {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options
        .open(&temporary)
        .map_err(|error| error.to_string())?;
    let written = (|| -> std::io::Result<()> {
        file.write_all(bytes)?;
        if !private && let Ok(original) = fs::metadata(path) {
            file.set_permissions(original.permissions())?;
        }
        file.sync_all()
    })();
    drop(file);
    let result = written.and_then(|_| fs::rename(&temporary, path));
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result.map_err(|error| error.to_string())
}

pub(super) fn scope_digest(value: &str) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(value.as_bytes())
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}
