//! PTY process layer: shell profiles/selection (RP-I9, eng-11) and
//! `portable-pty` spawn (Context7 `/websites/rs_portable-pty`:
//! `native_pty_system().openpty(PtySize{..})`, `CommandBuilder`
//! `cwd`/`env`/`arg`, `slave.spawn_command`, `master.take_writer` /
//! `try_clone_reader` / `resize`, `Child::wait`, `ChildKiller::kill`).
//!
//! The user terminal is the human's own shell at the project root —
//! unsandboxed by design and **never model-callable** (RP-F9). This
//! module knows nothing about owners or registries; `session.rs` owns
//! identity. Selection is pure-testable: environment lookup and the
//! executable probe are injected. No rc files are ever written, and
//! no login/`-NoProfile` flags are forced on user shells.

pub mod shell;
pub mod spawn;

pub use shell::{
    ShellKind, ShellProfile, is_executable_file, path_dirs, select_shell, select_shell_from_env,
};
pub use spawn::{
    ProcessError, PtyProcess, PtyReader, SpawnedChild, clamp_size, pty_size, spawn_program, spawn_pty,
};
