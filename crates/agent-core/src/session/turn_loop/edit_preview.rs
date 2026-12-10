//! Bounded, persisted previews for successful local edits.

use redchats_code_core::line_diff::{DiffKind, MAX_DIFF_CELLS, diff_lines, hunk_ranges};
use redchats_protocol::{DiffLine, DiffLineKind, Message};

use crate::tools::handlers::fs::AppliedTextEdit;
use super::EditObserver;

const MAX_PREVIEW_LINES: usize = 180;
const MAX_PREVIEW_BYTES: usize = 24 * 1024;

/// Use the exact text pair from the successful write. A later filesystem
/// read could pick up unrelated edits and make them appear to be the Agent's.
pub(super) fn attach(edit: &AppliedTextEdit, message: &mut Message, observe: Option<&EditObserver<'_>>) {
    let Message::Tool { id, diff, .. } = message else { return };
    let before = edit.before.as_deref();
    if let Some(observe) = observe {
        observe(id, &edit.path, before, &edit.after);
    }
    *diff = inline_diff(before, Some(&edit.after));
}

fn inline_diff(before: Option<&str>, after: Option<&str>) -> Option<Vec<DiffLine>> {
    if before == after {
        return None;
    }
    let before = before.unwrap_or_default();
    let after = after.unwrap_or_default();
    // Use borrowed lines until the changed window is known. A small change
    // should not allocate a separate string for every line of a large file.
    let before_lines = before.split_terminator('\n');
    let after_lines = after.split_terminator('\n');
    let before_len = before_lines.clone().count();
    let after_len = after_lines.clone().count();
    let prefix = before_lines.clone().zip(after_lines.clone()).take_while(|(a, b)| a == b).count();
    let suffix_limit = before_len.min(after_len) - prefix;
    let suffix = before_lines.clone().rev().zip(after_lines.clone().rev()).take(suffix_limit)
        .take_while(|(a, b)| a == b).count();
    let offset = prefix.saturating_sub(3);
    let tail = suffix.saturating_sub(3);
    let before_count = before_len - offset - tail;
    let after_count = after_len - offset - tail;
    if before_count.abs_diff(after_count) > MAX_PREVIEW_LINES
        || (before_count + 1).saturating_mul(after_count + 1) > MAX_DIFF_CELLS
    {
        return None;
    }
    let before_window = before_lines.skip(offset).take(before_count);
    let after_window = after_lines.skip(offset).take(after_count);
    let window_bytes: usize = before_window.clone().chain(after_window.clone()).map(str::len).sum();
    if window_bytes > MAX_PREVIEW_BYTES * 2 {
        return None;
    }
    let before: Vec<String> = before_window.map(str::to_owned).collect();
    let after: Vec<String> = after_window.map(str::to_owned).collect();
    let diff = diff_lines(&before, &after);
    if !diff.iter().any(|line| line.kind != DiffKind::Ctx) {
        return None;
    }
    let mut result = Vec::new();
    let mut bytes = 0;
    for (start, end) in hunk_ranges(&diff) {
        for line in &diff[start..end] {
            bytes += line.text.len();
            if result.len() == MAX_PREVIEW_LINES || bytes > MAX_PREVIEW_BYTES {
                return None;
            }
            let line_number = |index: usize| (offset + index + 1) as u64;
            result.push(DiffLine {
                kind: match line.kind {
                    DiffKind::Add => DiffLineKind::Add,
                    DiffKind::Del => DiffLineKind::Del,
                    DiffKind::Ctx => DiffLineKind::Ctx,
                },
                text: line.text.clone(),
                old_no: line.old_index.map(line_number),
                new_no: line.new_index.map(line_number),
            });
        }
    }
    Some(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn small_edit_in_large_file_keeps_original_line_numbers() {
        let prefix = "unchanged in the prefix\n".repeat(10_000);
        let suffix = "unchanged in the suffix\n".repeat(10_000);
        let before = format!("{prefix}old text\n{suffix}");
        let after = format!("{prefix}new text\n{suffix}");
        let diff = inline_diff(Some(&before), Some(&after)).expect("bounded inline diff");
        assert!(diff.iter().any(|line| line.text == "old text" && line.old_no == Some(10_001)));
        assert!(diff.iter().any(|line| line.text == "new text" && line.new_no == Some(10_001)));
    }
}
