//! Sandbox rejection type and fail-closed helpers.

use super::super::Backend;
use super::super::denial::{self, DenialVerdict, RunFailure};
use super::super::programs;
use super::super::seatbelt;
use std::fmt;
use std::io;
use std::path::{Path, PathBuf};
/// Every sandbox rejection; `Unavailable` carries the RP-I3 verdict.
#[derive(Debug)]
pub enum SandboxError {
    Unavailable {
        reason: String,
        verdict: DenialVerdict,
    },
    RelativeRoot(PathBuf),
    InvalidProgram(programs::ProgramError),
    Seatbelt(seatbelt::SeatbeltError),
    Spawn {
        source: io::Error,
        verdict: DenialVerdict,
    },
}
impl fmt::Display for SandboxError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unavailable { reason, .. } => write!(f, "{reason}"),
            Self::RelativeRoot(p) => write!(f, "sandbox root {} is not absolute", p.display()),
            Self::InvalidProgram(e) => write!(f, "{e}"),
            Self::Seatbelt(e) => write!(f, "{e}"),
            Self::Spawn { source, .. } => write!(f, "sandbox runner spawn failed: {source}"),
        }
    }
}
impl std::error::Error for SandboxError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::InvalidProgram(e) => Some(e),
            Self::Seatbelt(e) => Some(e),
            Self::Spawn { source, .. } => Some(source),
            _ => None,
        }
    }
}
impl From<programs::ProgramError> for SandboxError {
    fn from(e: programs::ProgramError) -> Self {
        Self::InvalidProgram(e)
    }
}
impl From<seatbelt::SeatbeltError> for SandboxError {
    fn from(e: seatbelt::SeatbeltError) -> Self {
        Self::Seatbelt(e)
    }
}
pub(super) fn unavailable(backend: Backend, reason: String) -> SandboxError {
    let verdict = denial::classify(&RunFailure {
        backend,
        runner_started: false,
        exit_code: None,
        stdout: String::new(),
        stderr: reason.clone(),
    });
    SandboxError::Unavailable { reason, verdict }
}
pub(super) fn validate_absolute(path: &Path) -> Result<(), SandboxError> {
    if !path.is_absolute() || path.to_string_lossy().contains('\0') {
        return Err(SandboxError::RelativeRoot(path.to_path_buf()));
    }
    Ok(())
}
