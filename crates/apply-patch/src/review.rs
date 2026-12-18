//! A stable partition of two immutable texts. Selection never reapplies a
//! patch against a file which may have changed while its review was open.
use crate::line_diff::{DiffKind, DiffLine, MAX_DIFF_CELLS, diff_lines, hunk_ranges};
use std::fmt::Write;
use std::ops::Range;

#[derive(Debug)]
pub struct Review {
    rows: Vec<DiffLine>,
    hunks: Vec<Range<usize>>,
    included: Vec<bool>,
}

fn lines(text: &str) -> Vec<String> {
    // Include terminators so changes to the final newline and CRLF have
    // the same status as every other byte in the user's approval.
    text.split_inclusive('\n').map(str::to_owned).collect()
}

impl Review {
    pub fn new(before: &str, after: &str) -> Option<Self> {
        if before == after {
            return None;
        }
        let n = before.split_inclusive('\n').count() + 1;
        let m = after.split_inclusive('\n').count() + 1;
        if n.saturating_mul(m) > MAX_DIFF_CELLS {
            return None;
        }
        let rows = diff_lines(&lines(before), &lines(after));
        let hunks: Vec<_> = hunk_ranges(&rows)
            .into_iter()
            .map(|(start, end)| start..end)
            .collect();
        let included = vec![true; hunks.len()];
        Some(Self {
            rows,
            hunks,
            included,
        })
    }

    pub fn count(&self) -> usize {
        self.hunks.len()
    }
    pub fn selected(&self) -> usize {
        self.included.iter().filter(|v| **v).count()
    }
    pub fn includes(&self, index: usize) -> bool {
        self.included.get(index).copied().unwrap_or(false)
    }
    pub fn toggle(&mut self, index: usize) {
        if let Some(bit) = self.included.get_mut(index) {
            *bit = !*bit;
        }
    }

    /// Assemble from the original row sequence. Unselected deletions remain
    /// in place. Unselected additions never enter the resulting text.
    pub fn result(&self) -> String {
        let mut output = String::new();
        let mut index = 0;
        for (pos, row) in self.rows.iter().enumerate() {
            while index < self.hunks.len() && self.hunks[index].end <= pos {
                index += 1;
            }
            let keep = match row.kind {
                DiffKind::Ctx => true,
                DiffKind::Del => !self.includes(index),
                DiffKind::Add => self.includes(index),
            };
            if keep {
                output.push_str(&row.text);
            }
        }
        output
    }

    pub fn preview(&self, index: usize) -> Option<String> {
        let range = self.hunks.get(index)?.clone();
        let rows = &self.rows[range.clone()];
        let start = self.rows[..range.start]
            .iter()
            .filter(|row| row.old_index.is_some())
            .count();
        let removed = rows.iter().filter(|row| row.kind == DiffKind::Del).count();
        let added = rows.iter().filter(|row| row.kind == DiffKind::Add).count();
        let mut output = format!("@@ original line {} · +{added} −{removed} @@\n", start + 1);
        for row in rows {
            let prefix = match row.kind {
                DiffKind::Ctx => ' ',
                DiffKind::Del => '-',
                DiffKind::Add => '+',
            };
            let _ = write!(output, "{prefix}{}", row.text);
            if !row.text.ends_with('\n') {
                output.push_str("\n\\ No newline at end of file\n");
            }
        }
        Some(output)
    }
}
