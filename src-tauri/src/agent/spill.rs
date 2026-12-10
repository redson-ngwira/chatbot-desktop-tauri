//! Spill store for oversized tool results (B-U4 / RP-U18).
//!
//! When a tool result exceeds the turn-loop detail cap, the host
//! writes the full text here and the loop lists a
//! `[truncated: N bytes omitted; source <locator>]` marker (the
//! format `bridge/ports/spill.ts` + `session/loop/tools/
//! spillAccess.ts` parse). `code_read_spill` reads a locator whole.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use serde::Serialize;

use super::files;

type CmdResult<T> = Result<T, String>;

/// `code_read_spill` result (`SpillReadResult` in shapes/media.ts).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpillReadResult {
    pub locator: String,
    pub text: String,
    pub bytes: u64,
}

static SPILL_SEQ: AtomicU64 = AtomicU64::new(0);

/// Sibling of the code-journals dir: `<app_data>/spill`.
pub(crate) fn spill_dir_for(journal_dir: &Path) -> PathBuf {
    match journal_dir.parent() {
        Some(app_data) => app_data.join("spill"),
        None => journal_dir.join("spill"),
    }
}

fn valid_locator(locator: &str) -> bool {
    locator.len() <= 128
        && locator.starts_with("spill-")
        && locator
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// Write `text` whole under `dir`; returns its locator. On IO
/// failure the locator is still returned (reads will miss honestly)
/// — spilling must never fail the turn itself.
pub(crate) fn spill_write(dir: &Path, text: &str) -> String {
    let seq = SPILL_SEQ.fetch_add(1, Ordering::Relaxed) + 1;
    let digest = redchats_code_core::paths::sha256_hex(text.as_bytes());
    let locator = format!("spill-{seq}-{}", &digest[..16.min(digest.len())]);
    if std::fs::create_dir_all(dir).is_ok() {
        let tmp = dir.join(format!(".{locator}.tmp"));
        let dst = dir.join(format!("{locator}.txt"));
        if std::fs::write(&tmp, text).is_ok() {
            let _ = std::fs::rename(&tmp, &dst);
        }
    }
    locator
}

/// Writer closure for `ToolHandlers::with_spiller`.
pub(crate) fn spill_writer(dir: PathBuf) -> impl Fn(&str) -> String + Send + Sync {
    move |text: &str| spill_write(&dir, text)
}

pub(crate) fn spill_read_inner(dir: &Path, locator: &str) -> CmdResult<SpillReadResult> {
    if !valid_locator(locator) {
        return Err(format!("invalid spill locator: {locator}"));
    }
    let path = dir.join(format!("{locator}.txt"));
    let bytes = std::fs::read(&path)
        .map_err(|e| format!("spill {locator} unavailable: {e}"))?;
    let text = String::from_utf8(bytes.clone())
        .map_err(|e| format!("spill {locator} is not valid UTF-8: {e}"))?;
    Ok(SpillReadResult {
        locator: locator.to_owned(),
        bytes: bytes.len() as u64,
        text,
    })
}

/// `code_read_spill {locator}` (B-U4).
#[tauri::command]
pub fn code_read_spill(app: tauri::AppHandle, locator: String) -> CmdResult<SpillReadResult> {
    let journal_dir = files::journal_dir(&app)?;
    spill_read_inner(&spill_dir_for(&journal_dir), &locator)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicU64 as Seq64;

    fn temp_dir(tag: &str) -> PathBuf {
        static N: Seq64 = Seq64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-spill-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn write_then_read_round_trips_whole_text() {
        let dir = temp_dir("rt");
        let text = "x".repeat(5000);
        let locator = spill_write(&dir, &text);
        assert!(valid_locator(&locator), "{locator}");
        let read = spill_read_inner(&dir, &locator).unwrap();
        assert_eq!(read.locator, locator);
        assert_eq!(read.text, text);
        assert_eq!(read.bytes, 5000);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn invalid_or_missing_locators_are_refused() {
        let dir = temp_dir("bad");
        for bad in ["", "../etc/passwd", "spill-../x", "other-1"] {
            assert!(spill_read_inner(&dir, bad).is_err(), "{bad:?} must refuse");
        }
        assert!(spill_read_inner(&dir, "spill-999-deadbeef").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
