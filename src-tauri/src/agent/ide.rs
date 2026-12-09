//! External-editor handoff (`agent_open_in_editor`).
//!
//! Detects the user's editor in order — `$REDCHATS_EDITOR`, then
//! `cursor`, `code`, `codium` on `PATH` — and falls back to the
//! platform opener (`xdg-open` / `open` / `cmd /c start`) only when
//! no editor is found. The target path must exist (a directory via
//! the shared `validate_root_dir` fence, a file via canonicalize);
//! nothing is shelled through a string — the editor is spawned with
//! `Command` argv and the canonical path as one argument. The
//! returned string names the program used (the resolved editor
//! path, the env override verbatim, or the platform opener).

use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use super::host::validate_root_dir;

type CmdResult<T> = Result<T, String>;

/// Editor binaries probed on `PATH`, in preference order.
pub const EDITOR_CANDIDATES: [&str; 3] = ["cursor", "code", "codium"];

/// One resolved launch: the program to spawn plus its argv (after
/// argv[0]); the target path is appended by the spawn step.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EditorLaunch {
    /// A resolved editor binary (env override verbatim, or a `PATH`
    /// hit's full path); display name is the program string itself.
    Program(String),
    /// The platform opener (`xdg-open`/`open`/`cmd /c start`); the
    /// display name is the opener program.
    Opener(String),
}

impl EditorLaunch {
    /// The program string named back to the caller.
    pub fn display_name(&self) -> &str {
        match self {
            EditorLaunch::Program(name) | EditorLaunch::Opener(name) => name,
        }
    }

    /// Spawn argv: the opener needs its verb (`start` on Windows,
    /// with an empty title argument so a quoted path is not taken
    /// as the title); editors just take the target path.
    fn argv(&self, target: &Path) -> (String, Vec<String>) {
        match self {
            EditorLaunch::Program(name) => (
                name.clone(),
                vec![target.to_string_lossy().into_owned()],
            ),
            EditorLaunch::Opener(name) if cfg!(target_os = "windows") => (
                name.clone(),
                vec![
                    "/c".to_owned(),
                    "start".to_owned(),
                    String::new(),
                    target.to_string_lossy().into_owned(),
                ],
            ),
            EditorLaunch::Opener(name) => {
                (name.clone(), vec![target.to_string_lossy().into_owned()])
            }
        }
    }
}

/// Does `candidate` resolve as an executable file (a path-like
/// program is checked directly, a bare name across `dirs`)?
fn is_executable(candidate: &Path) -> bool {
    let Ok(metadata) = std::fs::metadata(candidate) else {
        return false;
    };
    if !metadata.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        metadata.permissions().mode() & 0o111 != 0
    }
    #[cfg(not(unix))]
    {
        true
    }
}

/// Look up `program` in `dirs` (mirrors the `redchats-sandboxing`
/// `find_in_dirs` scan; a path-like program is checked directly).
/// On Windows the `.exe` spelling is probed too.
fn find_in_dirs(program: &str, dirs: &[PathBuf]) -> Option<PathBuf> {
    let path_like = program.contains('/') || (cfg!(windows) && program.contains('\\'));
    if path_like {
        let candidate = PathBuf::from(program);
        return is_executable(&candidate).then_some(candidate);
    }
    let mut names = vec![program.to_owned()];
    if cfg!(windows) && !program.ends_with(".exe") {
        names.push(format!("{program}.exe"));
    }
    dirs.iter()
        .flat_map(|dir| names.iter().map(move |name| dir.join(name)))
        .find(|candidate| is_executable(candidate))
}

fn platform_opener() -> &'static str {
    if cfg!(target_os = "windows") {
        "cmd"
    } else if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    }
}

/// Pure detection over injected inputs (testable without the host
/// environment): `$REDCHATS_EDITOR` — a path-like value (contains a
/// separator) must resolve to an executable file or it is refused
/// honestly (see [`detect_editor`]), a bare name is kept verbatim
/// and resolved by the OS at spawn — else the first
/// [`EDITOR_CANDIDATES`] hit in `dirs`, else the cfg platform
/// opener. `Err` only for a path-like env override that does not
/// resolve.
fn detect_editor_in(env_editor: Option<&str>, dirs: &[PathBuf]) -> CmdResult<EditorLaunch> {
    if let Some(value) = env_editor {
        let trimmed = value.trim();
        if !trimmed.is_empty() {
            let path_like = trimmed.contains('/')
                || (cfg!(windows) && trimmed.contains('\\'));
            if path_like {
                let candidate = PathBuf::from(trimmed);
                if !is_executable(&candidate) {
                    return Err(format!(
                        "REDCHATS_EDITOR {trimmed:?} is not an executable file"
                    ));
                }
            }
            return Ok(EditorLaunch::Program(trimmed.to_owned()));
        }
    }
    for candidate in EDITOR_CANDIDATES {
        if let Some(found) = find_in_dirs(candidate, dirs) {
            return Ok(EditorLaunch::Program(found.to_string_lossy().into_owned()));
        }
    }
    Ok(EditorLaunch::Opener(platform_opener().to_owned()))
}

/// Live detection: `$REDCHATS_EDITOR`, then `PATH` via the shared
/// `redchats-sandboxing` scan (the same helper the sandbox uses),
/// else the platform opener.
fn detect_editor() -> CmdResult<EditorLaunch> {
    let env_editor = std::env::var("REDCHATS_EDITOR").ok();
    let path_var = std::env::var_os("PATH");
    let dirs: Vec<PathBuf> = path_var
        .as_deref()
        .map(|v| std::env::split_paths(v).collect())
        .unwrap_or_default();
    if env_editor.as_deref().is_some_and(|v| !v.trim().is_empty()) {
        // Env override (trimmed, path-like values validated) wins in
        // both the live and the pure path — one rule, one helper.
        return detect_editor_in(env_editor.as_deref(), &dirs);
    }
    for candidate in EDITOR_CANDIDATES {
        if let Some(found) = redchats_sandboxing::find_in_path(candidate) {
            return Ok(EditorLaunch::Program(found.to_string_lossy().into_owned()));
        }
    }
    Ok(EditorLaunch::Opener(platform_opener().to_owned()))
}

/// Validate the handoff target: directories through the shared
/// root fence, files through canonicalize; anything else (missing,
/// fifo, …) is an honest error naming the path.
fn validate_target(path: &Path) -> CmdResult<PathBuf> {
    if path.as_os_str().is_empty() {
        return Err("editor path is empty".to_owned());
    }
    let canonical = path
        .canonicalize()
        .map_err(|e| format!("editor path {} unavailable: {e}", path.display()))?;
    if canonical.is_dir() {
        validate_root_dir(&canonical)
    } else if canonical.is_file() {
        Ok(canonical)
    } else {
        Err(format!("editor path {} is neither a file nor a directory", canonical.display()))
    }
}

/// `agent_open_in_editor` core over an injected launch (test seam):
/// validate, spawn argv-style with stdio detached, and report the
/// program used. A spawn failure is an honest error (nothing found
/// / not executable), never a claimed success.
fn open_with_launch(launch: &EditorLaunch, target: &Path) -> CmdResult<String> {
    let target = validate_target(target)?;
    let (program, args) = launch.argv(&target);
    Command::new(OsStr::new(&program))
        .args(&args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("editor {program} could not be launched: {e}"))?;
    Ok(launch.display_name().to_owned())
}

/// `agent_open_in_editor` core: detect, then open.
pub(crate) fn open_inner(path: &Path) -> CmdResult<String> {
    let target = validate_target(path)?;
    let launch = detect_editor()?;
    open_with_launch(&launch, &target)
}

#[tauri::command]
pub fn agent_open_in_editor(path: String) -> CmdResult<String> {
    open_inner(Path::new(&path))
}

#[cfg(test)]
mod tests;
