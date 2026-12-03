use std::path::{Path, PathBuf};

use portable_pty::{CommandBuilder, PtySize};

pub fn size(cols: u16, rows: u16) -> Result<PtySize, String> {
    if !(2..=500).contains(&cols) || !(2..=300).contains(&rows) {
        return Err("Terminal dimensions are out of range.".into());
    }
    Ok(PtySize {
        rows,
        cols,
        pixel_width: 0,
        pixel_height: 0,
    })
}

#[cfg(unix)]
fn shell() -> PathBuf {
    std::env::var_os("SHELL")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute() && path.is_file())
        .unwrap_or_else(|| PathBuf::from("/bin/sh"))
}

#[cfg(windows)]
fn shell() -> PathBuf {
    std::env::var_os("COMSPEC")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute() && path.is_file())
        .unwrap_or_else(|| PathBuf::from("cmd.exe"))
}

pub fn command(root: &Path) -> CommandBuilder {
    let mut command = CommandBuilder::new(shell());
    command.cwd(root);
    command.env("TERM", "xterm-256color");
    #[cfg(windows)]
    command.arg("/D");
    command
}

#[cfg(unix)]
pub fn hangup_foreground(master: &dyn portable_pty::MasterPty) {
    if let Some(group) = master.process_group_leader() {
        // The group is read from this terminal's master, never from IPC.
        // Exclude the desktop process's group before signaling the shell job.
        if group > 1 && group != unsafe { libc::getpgrp() } {
            unsafe { libc::killpg(group, libc::SIGHUP) };
        }
    }
}
