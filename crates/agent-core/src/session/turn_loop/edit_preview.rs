//! Bounded, persisted previews for successful local edits.

use std::path::Path;

use redchats_code_core::{
    CheckedTarget,
    line_diff::{DiffKind, MAX_DIFF_CELLS, diff_lines, hunk_ranges, split_lines},
    resolve, snapshot,
};
use redchats_protocol::{DiffLine, DiffLineKind, Message};
use serde_json::Value;

use crate::{client::ToolCallReq, session::TurnContext};
use super::EditObserver;

const MAX_PREVIEW_LINES: usize = 180;
const MAX_PREVIEW_BYTES: usize = 24 * 1024;

pub(super) struct EditPreview {
    target: CheckedTarget,
    before: Option<String>,
}

impl EditPreview {
    pub(super) fn capture(call: &ToolCallReq, ctx: &TurnContext) -> Option<Self> {
        if !ctx.mode.permits_mutations() || !matches!(call.name.as_str(), "write_file" | "edit_file") {
            return None;
        }
        let args: Value = serde_json::from_str(&call.args_json).ok()?;
        let path = args.get("path")?.as_str()?;
        let target = resolve(&ctx.cwd, Path::new(path)).ok()?;
        let before = snapshot(&target).ok()?;
        Some(Self { target, before })
    }

    /// Attach only to a successful call and only after reading the actual
    /// on-disk result. Preview failures never change the tool's outcome.
    pub(super) fn attach(self, message: &mut Message, observe: Option<&EditObserver<'_>>) {
        let Message::Tool { id, diff, .. } = message else { return };
        let Ok(Some(after)) = snapshot(&self.target) else { return };
        let before = self.before.as_deref();
        if before != Some(after.as_str()) {
            if let Some(observe) = observe {
                observe(id, self.target.relative(), before, &after);
            }
        }
        *diff = inline_diff(before, Some(&after));
    }
}

fn inline_diff(before: Option<&str>, after: Option<&str>) -> Option<Vec<DiffLine>> {
    if before == after {
        return None;
    }
    let before = split_lines(before);
    let after = split_lines(after);
    let prefix = before.iter().zip(&after).take_while(|(a, b)| a == b).count();
    let suffix = before[prefix..].iter().rev().zip(after[prefix..].iter().rev())
        .take_while(|(a, b)| a == b).count();
    let offset = prefix.saturating_sub(3);
    let tail = suffix.saturating_sub(3);
    let before = &before[offset..before.len() - tail];
    let after = &after[offset..after.len() - tail];
    if (before.len() + 1).saturating_mul(after.len() + 1) > MAX_DIFF_CELLS {
        return None;
    }
    let diff = diff_lines(before, after);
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
