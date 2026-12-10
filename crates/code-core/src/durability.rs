//! Atomic-write durability outcomes (RP-U14): the `sync_all` result
//! every platform already had, plus the macOS `F_FULLFSYNC` branch.
//! The macOS measurement leg is RP-I13 (B-MAC unverified here); this
//! module names outcomes only — plain writes discard them.

use std::fs;

/// Named durability outcome of an atomic write (RP-U14). The plain
/// `atomic_write`/`atomic_write_private` entry points discard it,
/// preserving their pre-existing semantics exactly.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DurabilityOutcome {
    /// `sync_all` only — every non-macOS platform, always.
    Synced,
    /// macOS: `F_FULLFSYNC` succeeded on the temp fd after `sync_all`.
    FullSynced,
    /// macOS: `F_FULLFSYNC` attempted and refused; the `sync_all`
    /// result stands (never weaker than pre-RP-U14 behaviour).
    FullSyncFallback,
}

/// Platform branch for the RP-U14 fullfsync probe (`"macos"` only
/// where the `cfg(macos)` branch exists).
pub const fn fullsync_platform() -> &'static str {
    #[cfg(target_os = "macos")]
    {
        "macos"
    }
    #[cfg(target_os = "linux")]
    {
        "linux"
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        "other"
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn fullsync_after_sync(file: &fs::File) -> DurabilityOutcome {
    use std::os::unix::io::AsRawFd;
    // SAFETY: `file` is a live caller-owned fd here; F_FULLFSYNC takes
    // no variadic argument (libc apple target, value 51).
    let rc = unsafe { libc::fcntl(file.as_raw_fd(), libc::F_FULLFSYNC) };
    if rc == 0 {
        DurabilityOutcome::FullSynced
    } else {
        DurabilityOutcome::FullSyncFallback
    }
}

#[cfg(not(target_os = "macos"))]
pub(crate) fn fullsync_after_sync(_file: &fs::File) -> DurabilityOutcome {
    DurabilityOutcome::Synced
}
