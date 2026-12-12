//! Measured transcript labels for the turn loop: the thought-row
//! duration, the whole-turn "worked for" duration, and the cap on
//! persisted provider reasoning. All values come from real elapsed
//! time / real provider text — nothing here invents content.

use std::time::Duration;

/// Cursor's thought meta line from a measured model-round duration:
/// sub-second rounds read "Thought briefly", longer ones carry the
/// elapsed time ("Thought 7s", "Thought 1m 9s").
pub(super) fn thought_label_for(elapsed: Duration) -> String {
    match format_duration(elapsed) {
        Some(duration) => format!("Thought {duration}"),
        None => "Thought briefly".to_owned(),
    }
}

/// Cap on persisted thought-body text (24 KiB, char-boundary safe,
/// trailing whitespace trimmed). Blank reasoning persists as `None`
/// so the row renders its label alone, exactly like a provider
/// that sent no reasoning at all.
const MAX_THOUGHT_BODY_BYTES: usize = 24 * 1024;

pub(super) fn cap_thought_body(reasoning: &str) -> Option<String> {
    let trimmed = reasoning.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed.len() <= MAX_THOUGHT_BODY_BYTES {
        return Some(trimmed.to_owned());
    }
    let mut end = MAX_THOUGHT_BODY_BYTES;
    while !trimmed.is_char_boundary(end) {
        end -= 1;
    }
    Some(trimmed[..end].to_owned())
}

/// Whole-turn duration for the "Worked for …" row; sub-second turns
/// omit the row entirely instead of showing a zero.
pub(super) fn worked_label_for(elapsed: Duration) -> Option<String> {
    format_duration(elapsed)
}

fn format_duration(elapsed: Duration) -> Option<String> {
    let secs = elapsed.as_secs();
    if secs < 1 {
        return None;
    }
    let (mins, rem) = (secs / 60, secs % 60);
    if mins == 0 {
        Some(format!("{secs}s"))
    } else if rem == 0 {
        Some(format!("{mins}m"))
    } else {
        Some(format!("{mins}m {rem}s"))
    }
}

#[cfg(test)]
mod label_tests {
    use std::time::Duration;

    use super::{format_duration, thought_label_for, worked_label_for};

    #[test]
    fn thought_label_uses_briefly_under_a_second_then_elapsed() {
        assert_eq!(thought_label_for(Duration::from_millis(400)), "Thought briefly");
        assert_eq!(thought_label_for(Duration::from_secs(7)), "Thought 7s");
        assert_eq!(thought_label_for(Duration::from_secs(69)), "Thought 1m 9s");
        assert_eq!(thought_label_for(Duration::from_secs(120)), "Thought 2m");
    }

    #[test]
    fn worked_label_omits_subsecond_turns() {
        assert_eq!(worked_label_for(Duration::from_millis(10)), None);
        assert_eq!(worked_label_for(Duration::from_secs(21)).as_deref(), Some("21s"));
        assert_eq!(format_duration(Duration::from_secs(61)).as_deref(), Some("1m 1s"));
    }
}
