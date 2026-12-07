use std::ffi::OsString;
use std::path::{Path, PathBuf};

/// Shell family, recorded for F11 lifecycle handling (OSC hooks are
/// per-shell; absence must degrade silently — eng-11).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShellKind {
    Posix,
    PowerShell,
    Cmd,
}

/// One selectable shell: explicit data, logged by path only (RP-I9).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ShellProfile {
    pub id: String,
    pub label: String,
    pub path: PathBuf,
    pub args: Vec<String>,
    pub kind: ShellKind,
}

/// Real-filesystem executable probe (unix: regular file + exec bit).
pub fn is_executable_file(path: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::metadata(path).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
    }
    #[cfg(not(unix))]
    {
        std::fs::metadata(path).is_ok_and(|m| m.is_file())
    }
}

/// Split a `PATH`-style value into directories (platform separator).
pub fn path_dirs(value: &str) -> Vec<PathBuf> {
    value
        .split(std::path::MAIN_SEPARATOR)
        .filter(|d| !d.is_empty())
        .map(PathBuf::from)
        .collect()
}

/// PATH-search a bare program name over inherited dirs + well-known
/// dirs (GUI-launched apps inherit a minimal `PATH` — RP-I9).
fn find_in_dirs(
    name: &str,
    dirs: &[PathBuf],
    extra: &[PathBuf],
    executable: &dyn Fn(&Path) -> bool,
) -> Option<PathBuf> {
    for dir in dirs.iter().chain(extra.iter()) {
        let candidate = dir.join(name);
        if executable(&candidate) {
            return Some(candidate);
        }
    }
    None
}

fn kind_for(path: &Path) -> ShellKind {
    // Last component across both separators (Windows paths classify
    // correctly even when this code is built/tested on unix).
    let name = path.to_string_lossy();
    let last = name.rsplit(['/', '\\']).next().unwrap_or_default();
    let stem = last
        .rsplit_once('.')
        .map_or(last, |(stem, _ext)| stem)
        .to_ascii_lowercase();
    match stem.as_str() {
        "pwsh" | "powershell" => ShellKind::PowerShell,
        "cmd" => ShellKind::Cmd,
        _ => ShellKind::Posix,
    }
}

fn profile_for(path: PathBuf) -> ShellProfile {
    let kind = kind_for(&path);
    let name = path.to_string_lossy();
    let last = name.rsplit(['/', '\\']).next().unwrap_or("shell");
    let stem = last
        .rsplit_once('.')
        .map_or(last, |(stem, _ext)| stem)
        .to_owned();
    let args = match kind {
        ShellKind::Cmd => vec!["/D".to_owned()],
        _ => Vec::new(),
    };
    ShellProfile {
        id: stem.clone(),
        label: stem,
        path,
        args,
        kind,
    }
}

/// Well-known shell locations beyond inherited `PATH` (Homebrew on
/// macOS, system dirs elsewhere). Windows additions live in
/// [`select_windows_shell`].
#[cfg(not(target_os = "windows"))]
fn well_known_dirs() -> Vec<PathBuf> {
    ["/opt/homebrew/bin", "/usr/local/bin", "/bin", "/usr/bin"]
        .iter()
        .map(PathBuf::from)
        .collect()
}

#[cfg(not(target_os = "windows"))]
fn select_unix_shell(
    env_var: &dyn Fn(&str) -> Option<OsString>,
    executable: &dyn Fn(&Path) -> bool,
) -> ShellProfile {
    let dirs = env_var("PATH")
        .map(|p| path_dirs(&p.to_string_lossy()))
        .unwrap_or_default();
    let known = well_known_dirs();
    if let Some(raw) = env_var("SHELL") {
        let text = raw.to_string_lossy().into_owned();
        let candidate = Path::new(&text);
        let resolved = if candidate.is_absolute() && executable(candidate) {
            Some(candidate.to_path_buf())
        } else if !text.contains('/') && !text.contains('\\') && !text.is_empty() {
            find_in_dirs(&text, &dirs, &known, executable)
        } else {
            None
        };
        if let Some(path) = resolved {
            return profile_for(path);
        }
    }
    for name in ["zsh", "fish", "bash", "sh"] {
        if let Some(path) = find_in_dirs(name, &dirs, &known, executable) {
            return profile_for(path);
        }
    }
    // `/bin/sh` floor: returned even if the probe missed it, so spawn
    // fails with a named `ShellMissing` instead of a silent fallback.
    profile_for(PathBuf::from("/bin/sh"))
}

#[cfg(target_os = "windows")]
fn select_windows_shell(
    env_var: &dyn Fn(&str) -> Option<OsString>,
    executable: &dyn Fn(&Path) -> bool,
) -> ShellProfile {
    let dirs = env_var("PATH")
        .map(|p| path_dirs(&p.to_string_lossy()))
        .unwrap_or_default();
    let mut known: Vec<PathBuf> = Vec::new();
    for var in ["ProgramFiles", "ProgramW6432"] {
        if let Some(base) = env_var(var) {
            let base = PathBuf::from(base);
            known.push(base.join("PowerShell").join("7"));
            known.push(base.join("Git").join("bin"));
        }
    }
    if let Some(sys) = env_var("SystemRoot").or_else(|| env_var("windir")) {
        known.push(
            PathBuf::from(sys)
                .join("System32")
                .join("WindowsPowerShell")
                .join("v1.0"),
        );
    }
    for name in ["pwsh.exe", "powershell.exe", "bash.exe"] {
        if let Some(path) = find_in_dirs(name, &dirs, &known, executable) {
            return profile_for(path);
        }
    }
    // `cmd /D` floor (RP-I9): `%COMSPEC%` if usable, else `cmd.exe`.
    if let Some(comspec) = env_var("COMSPEC") {
        let path = PathBuf::from(comspec);
        if executable(&path) {
            return profile_for(path);
        }
    }
    profile_for(PathBuf::from("cmd.exe"))
}

/// Select the user shell (RP-I9): Unix `$SHELL` (absolute, or bare
/// name resolved over inherited `PATH` + well-known dirs) then
/// `zsh→fish→bash→sh`; Windows `pwsh→powershell→Git Bash→cmd /D`.
/// Predictable default, path-only logging is the caller's duty.
pub fn select_shell(
    env_var: &dyn Fn(&str) -> Option<OsString>,
    executable: &dyn Fn(&Path) -> bool,
) -> ShellProfile {
    #[cfg(target_os = "windows")]
    {
        select_windows_shell(env_var, executable)
    }
    #[cfg(not(target_os = "windows"))]
    {
        select_unix_shell(env_var, executable)
    }
}

/// Select using the real environment and filesystem.
pub fn select_shell_from_env() -> ShellProfile {
    select_shell(&|key| std::env::var_os(key), &is_executable_file)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;
    fn env(pairs: &[(&str, &str)]) -> impl Fn(&str) -> Option<OsString> {
        let map: std::collections::HashMap<String, OsString> = pairs
            .iter()
            .map(|(k, v)| ((*k).to_owned(), OsString::from(*v)))
            .collect();
        move |key| map.get(key).cloned()
    }
    fn only(paths: &[&str]) -> impl Fn(&Path) -> bool {
        let set: HashSet<PathBuf> = paths.iter().map(PathBuf::from).collect();
        move |p: &Path| set.contains(p)
    }
    #[cfg(not(target_os = "windows"))]
    #[test]
    fn unix_shell_prefers_absolute_env_shell() {
        let e = env(&[("SHELL", "/opt/custom/msh")]);
        let probe = only(&["/opt/custom/msh", "/bin/sh"]);
        let got = select_shell(&e, &probe);
        assert_eq!(got.path, PathBuf::from("/opt/custom/msh"));
    }
    #[cfg(not(target_os = "windows"))]
    #[test]
    fn unix_shell_resolves_bare_env_and_falls_back_in_order() {
        // Bare `$SHELL` searches inherited PATH then well-known dirs.
        let e = env(&[("SHELL", "fish"), ("PATH", "/nowhere")]);
        let probe = only(&["/usr/bin/fish", "/bin/bash"]);
        assert_eq!(
            select_shell(&e, &probe).path,
            PathBuf::from("/usr/bin/fish")
        );
        // Unknown $SHELL → zsh → fish → bash → /bin/sh floor.
        let e2 = env(&[("SHELL", "/missing/shell"), ("PATH", "/nowhere")]);
        let probe2 = only(&["/bin/bash", "/bin/sh"]);
        assert_eq!(select_shell(&e2, &probe2).path, PathBuf::from("/bin/bash"));
        let probe3 = only(&[]);
        assert_eq!(
            select_shell(&env(&[]), &probe3).path,
            PathBuf::from("/bin/sh"),
            "floor returned for a named spawn failure"
        );
    }
    #[cfg(target_os = "windows")]
    #[test]
    fn windows_shell_orders_pwsh_powershell_gitbash_cmd() {
        let probe = only(&[r"C:\tools\pwsh.exe", r"C:\tools\powershell.exe"]);
        let e = env(&[("PATH", r"C:\tools")]);
        assert_eq!(select_shell(&e, &probe).kind, ShellKind::PowerShell);
        let none = only(&[]);
        let floor = select_shell(&env(&[]), &none);
        assert_eq!(floor.kind, ShellKind::Cmd);
        assert_eq!(floor.args, ["/D"]);
    }
    #[test]
    fn profile_kind_classifies_pwsh_and_cmd() {
        let pwsh = profile_for(PathBuf::from(r"C:\Program Files\PowerShell\7\pwsh.exe"));
        assert_eq!(pwsh.kind, ShellKind::PowerShell);
        let cmd = profile_for(PathBuf::from(r"C:\Windows\System32\cmd.exe"));
        assert_eq!(cmd.kind, ShellKind::Cmd);
        assert_eq!(cmd.args, ["/D"]);
        let bash = profile_for(PathBuf::from("/bin/bash"));
        assert_eq!(bash.kind, ShellKind::Posix);
        assert!(bash.args.is_empty());
    }
}
