use super::shell::ShellProfile;
use portable_pty::{Child, ChildKiller, CommandBuilder, MasterPty, PtySize};
use std::fmt;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Every PTY spawn rejection, as a handleable enum.
#[derive(Debug)]
pub enum ProcessError {
    Io(io::Error),
    /// Cwd is not an existing directory (checked before spawn).
    InvalidCwd(PathBuf),
    /// Selected shell path disappeared between selection and spawn.
    ShellMissing(PathBuf),
}

impl fmt::Display for ProcessError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io(e) => write!(f, "terminal process i/o: {e}"),
            Self::InvalidCwd(p) => write!(f, "terminal cwd {} is not a directory", p.display()),
            Self::ShellMissing(p) => write!(f, "terminal shell {} not found", p.display()),
        }
    }
}

impl std::error::Error for ProcessError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Io(e) => Some(e),
            _ => None,
        }
    }
}

impl From<io::Error> for ProcessError {
    fn from(e: io::Error) -> Self {
        Self::Io(e)
    }
}

/// portable-pty reports `anyhow::Error`; flatten to io at this boundary
/// (host-boundary reporting style, RP-A10) without taking an anyhow dep.
fn pty_err<E: std::fmt::Display>(error: E) -> ProcessError {
    ProcessError::Io(io::Error::other(error.to_string()))
}

/// Clamp a requested cell size (both layers, eng-11): 2..=500 cols,
/// 2..=300 rows. Zero (hidden element) never reaches the PTY.
pub fn clamp_size(cols: u16, rows: u16) -> (u16, u16) {
    (cols.clamp(2, 500), rows.clamp(2, 300))
}

pub fn pty_size(cols: u16, rows: u16) -> PtySize {
    let (cols, rows) = clamp_size(cols, rows);
    PtySize {
        rows,
        cols,
        pixel_width: 0,
        pixel_height: 0,
    }
}

/// A spawned PTY: master (resize), writer (user input), killer
/// (graceful `kill()`; unix SIGHUP to the child, Win32 terminate).
/// The `Child` itself moves to the session's waiter thread (`wait()`).
pub struct PtyProcess {
    pub master: Mutex<Box<dyn MasterPty + Send>>,
    pub writer: Mutex<Box<dyn Write + Send>>,
    pub killer: Mutex<Box<dyn ChildKiller + Send + Sync>>,
    #[cfg(unix)]
    pub process_group_leader: Option<libc::pid_t>,
}

impl PtyProcess {
    pub fn write(&self, data: &[u8]) -> Result<usize, io::Error> {
        let mut writer = self.writer.lock().map_err(|_| {
            io::Error::new(io::ErrorKind::Interrupted, "terminal writer lock poisoned")
        })?;
        writer.write_all(data)?;
        writer.flush()?;
        Ok(data.len())
    }

    pub fn resize(&self, cols: u16, rows: u16) -> Result<(), ProcessError> {
        let master = self
            .master
            .lock()
            .map_err(|_| io::Error::new(io::ErrorKind::Interrupted, "pty master lock poisoned"))?;
        master.resize(pty_size(cols, rows)).map_err(pty_err)?;
        Ok(())
    }

    /// Graceful close signal (portable-pty `kill()`): unix SIGHUP,
    /// Windows process termination. Force escalation is session-level.
    pub fn signal_close(&self) -> Result<(), io::Error> {
        let mut killer = self.killer.lock().map_err(|_| {
            io::Error::new(io::ErrorKind::Interrupted, "terminal killer lock poisoned")
        })?;
        killer.kill()
    }

    /// Unix force signal: SIGKILL to the foreground process group
    /// (never our own group). Windows has no group kill — the caller
    /// records ConPTY orphan risk honestly (RP-I9/B-WIN) and the
    /// single-child `signal_close` is the only lever there.
    #[cfg(unix)]
    pub fn signal_force(&self) {
        if let Some(pgid) = self.process_group_leader
            && pgid > 1
            && pgid != unsafe { libc::getpgrp() }
        {
            unsafe {
                libc::killpg(pgid, libc::SIGKILL);
            }
            return;
        }
        let _ = self.signal_close();
    }

    #[cfg(not(unix))]
    pub fn signal_force(&self) {
        let _ = self.signal_close();
    }
}

/// The `Child` handle moved to the session waiter thread.
pub type SpawnedChild = Box<dyn Child + Send + Sync>;
/// The reader end moved to the session reader thread.
pub type PtyReader = Box<dyn Read + Send>;

/// Spawn `profile`'s shell in a fresh PTY at `cwd` with cell size
/// `(cols, rows)`. Returns the process handles, the `child` for the
/// waiter thread, and the reader end for the reader thread. The slave
/// end is dropped after spawn so reader EOF tracks child exit.
pub fn spawn_pty(
    profile: &ShellProfile,
    cwd: &Path,
    cols: u16,
    rows: u16,
) -> Result<(PtyProcess, SpawnedChild, PtyReader), ProcessError> {
    spawn_program(&profile.path, &profile.args, cwd, cols, rows)
}

pub fn spawn_program(
    program: &Path,
    args: &[String],
    cwd: &Path,
    cols: u16,
    rows: u16,
) -> Result<(PtyProcess, SpawnedChild, PtyReader), ProcessError> {
    if !cwd.is_dir() {
        return Err(ProcessError::InvalidCwd(cwd.to_path_buf()));
    }
    let system = portable_pty::native_pty_system();
    let pair = system.openpty(pty_size(cols, rows)).map_err(pty_err)?;
    let mut cmd = CommandBuilder::new(program);
    for arg in args {
        cmd.arg(arg);
    }
    cmd.cwd(cwd);
    cmd.env("TERM", "xterm-256color");
    let portable_pty::PtyPair { slave, master } = pair;
    let child = slave.spawn_command(cmd).map_err(pty_err)?;
    drop(slave);
    #[cfg(unix)]
    let process_group_leader = master.process_group_leader();
    let reader = master.try_clone_reader().map_err(|error| {
        let _ = child.clone_killer().kill();
        pty_err(error)
    })?;
    let writer = master.take_writer().map_err(|error| {
        let _ = child.clone_killer().kill();
        pty_err(error)
    })?;
    let killer = child.clone_killer();
    Ok((
        PtyProcess {
            master: Mutex::new(master),
            writer: Mutex::new(writer),
            killer: Mutex::new(killer),
            #[cfg(unix)]
            process_group_leader,
        },
        child,
        reader,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn size_clamps_both_layers() {
        assert_eq!(clamp_size(0, 0), (2, 2));
        assert_eq!(clamp_size(80, 24), (80, 24));
        assert_eq!(clamp_size(9999, 9999), (500, 300));
        let size = pty_size(0, 9999);
        assert_eq!((size.cols, size.rows), (2, 300));
        assert_eq!(size.pixel_width, 0);
    }
}
