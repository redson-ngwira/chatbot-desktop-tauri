//! Rollout reading and replay.

use std::path::Path;

use crate::recorder::{Result, RolloutError, RolloutEvent};

/// Reads rollout files back into events.
pub struct RolloutReader;

impl RolloutReader {
    /// Read every event from the rollout at `path`, in file order.
    ///
    /// A trailing empty line (the file ends after the final newline, or
    /// with extra blank lines) is tolerated. A malformed or blank line
    /// anywhere else is a loud [`RolloutError::MalformedLine`] naming the
    /// 1-based line number.
    pub fn read(path: impl AsRef<Path>) -> Result<Vec<RolloutEvent>> {
        let path = path.as_ref();
        let contents = std::fs::read_to_string(path).map_err(|source| RolloutError::Io {
            path: path.to_path_buf(),
            source,
        })?;
        let lines: Vec<&str> = contents.lines().collect();
        // Trailing empty lines carry no event; ignore them, but a blank
        // line before the last event is corruption, not padding.
        let effective_len = lines
            .iter()
            .rposition(|line| !line.trim().is_empty())
            .map(|index| index + 1)
            .unwrap_or(0);

        let mut events = Vec::with_capacity(effective_len);
        for (index, line) in lines[..effective_len].iter().enumerate() {
            let line_no = index + 1;
            if line.trim().is_empty() {
                return Err(RolloutError::MalformedLine {
                    line: line_no,
                    message: "blank line in the middle of the rollout".to_owned(),
                });
            }
            let event: RolloutEvent =
                serde_json::from_str(line).map_err(|source| RolloutError::MalformedLine {
                    line: line_no,
                    message: source.to_string(),
                })?;
            events.push(event);
        }
        Ok(events)
    }
}

/// Replay `events` as their kinds, in order. Pure: no I/O, no mutation.
pub fn replay(events: &[RolloutEvent]) -> Vec<String> {
    events.iter().map(|event| event.kind.clone()).collect()
}
