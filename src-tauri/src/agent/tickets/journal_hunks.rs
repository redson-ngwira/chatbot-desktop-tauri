//! Per-hunk staging (`code_stage_hunks`) over the shared
//! `redchats-code-review` journal — see `bridge/ports/proposals.ts`
//! and `panes/hunkSplit.ts`. Splitting this out of `journal_cmds`
//! keeps both files inside the Rust size budget; the command
//! registers as `tickets::journal_hunks::code_stage_hunks` in
//! `lib.rs`, while only the DTO is re-exported from `journal_cmds`.

use std::path::Path;

use serde::Serialize;
use tauri::AppHandle;

use redchats_code_review::{JournalHandle, Phase};

use super::CmdResult;
use super::files;
use crate::agent::host::{require_account, validate_root_dir};

/// `code_stage_hunks` result (mirrors `StageHunksResult` in
/// `bridge/ports/proposals.ts`): the (possibly new) staged record
/// identity. `revision` is the fenced revision the addressed record
/// carries after staging; when staging drops the record (every kept
/// hunk rejected back to the baseline), it is the revision the
/// dropped record would have carried (`expected + 1`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StageHunksResultDto {
    pub id: String,
    pub revision: u64,
}

fn stale_revision_error(id: &str, expected: u64, actual: u64) -> String {
    // Mirrors `JournalError::StaleRevision` Display exactly.
    format!("edit {id:?} is revision {actual} (expected {expected})")
}

fn not_found_error(id: &str) -> String {
    // Mirrors `JournalError::NotFound` Display exactly.
    format!("no journalled edit {id:?}")
}

/// One line of the LCS line diff (frontend `diffLines.ts` semantics:
/// `del` wins ties over `add`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum DiffKind {
    Ctx,
    Del,
    Add,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct DiffLine {
    kind: DiffKind,
    text: String,
    old_index: Option<usize>,
    new_index: Option<usize>,
}

/// Split content into lines exactly like the frontend
/// (`splitContentLines`): `None`/empty → no lines; a trailing empty
/// fragment after a final newline is dropped.
fn split_lines(text: Option<&str>) -> Vec<String> {
    match text {
        None | Some("") => Vec::new(),
        Some(raw) => {
            let mut lines: Vec<String> = raw.split('\n').map(str::to_owned).collect();
            if lines.last().is_some_and(|l| l.is_empty()) {
                lines.pop();
            }
            lines
        }
    }
}

/// Whether `text` ends with a newline (empty/absent → false).
fn has_trailing_newline(text: Option<&str>) -> bool {
    text.is_some_and(|t| t.ends_with('\n'))
}

const MAX_DIFF_CELLS: usize = 1_000_001;

/// LCS line diff mirroring `diffContentLines` in
/// `src/code-mode/panes/diffLines.ts` field-for-field (including the
/// oversized fallback: every before line deleted, every after line
/// added), so hunk numbering here lines up with the frontend splits
/// in `hunkSplit.ts`. The DP table is built back-to-front and
/// walked with delete-on-tie, exactly as the TS does.
fn diff_lines(before: &[String], after: &[String]) -> Vec<DiffLine> {
    let (n, m) = (before.len(), after.len());
    if n.saturating_add(1).saturating_mul(m.saturating_add(1)) > MAX_DIFF_CELLS {
        let mut lines: Vec<DiffLine> = before
            .iter()
            .enumerate()
            .map(|(i, text)| DiffLine {
                kind: DiffKind::Del,
                text: text.clone(),
                old_index: Some(i),
                new_index: None,
            })
            .collect();
        lines.extend(after.iter().enumerate().map(|(j, text)| DiffLine {
            kind: DiffKind::Add,
            text: text.clone(),
            old_index: None,
            new_index: Some(j),
        }));
        return lines;
    }
    let width = m + 1;
    let mut dp = vec![0u32; (n + 1) * (m + 1)];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            dp[i * width + j] = if before[i] == after[j] {
                dp[(i + 1) * width + (j + 1)] + 1
            } else {
                dp[(i + 1) * width + j].max(dp[i * width + (j + 1)])
            };
        }
    }
    let mut lines = Vec::new();
    let (mut i, mut j) = (0usize, 0usize);
    while i < n && j < m {
        if before[i] == after[j] {
            lines.push(DiffLine {
                kind: DiffKind::Ctx,
                text: before[i].clone(),
                old_index: Some(i),
                new_index: Some(j),
            });
            i += 1;
            j += 1;
        } else if dp[(i + 1) * width + j] >= dp[i * width + (j + 1)] {
            lines.push(DiffLine {
                kind: DiffKind::Del,
                text: before[i].clone(),
                old_index: Some(i),
                new_index: None,
            });
            i += 1;
        } else {
            lines.push(DiffLine {
                kind: DiffKind::Add,
                text: after[j].clone(),
                old_index: None,
                new_index: Some(j),
            });
            j += 1;
        }
    }
    while i < n {
        lines.push(DiffLine {
            kind: DiffKind::Del,
            text: before[i].clone(),
            old_index: Some(i),
            new_index: None,
        });
        i += 1;
    }
    while j < m {
        lines.push(DiffLine {
            kind: DiffKind::Add,
            text: after[j].clone(),
            old_index: None,
            new_index: Some(j),
        });
        j += 1;
    }
    lines
}

/// Hunk line ranges `[start, end)` mirroring `hunkRanges` in
/// `hunkSplit.ts` (3 lines of context; a gap of more than
/// `2 * context` unchanged lines splits). An all-context diff is
/// one pseudo-hunk so indices stay total.
fn hunk_ranges(lines: &[DiffLine]) -> Vec<(usize, usize)> {
    const CONTEXT: usize = 3;
    let changes: Vec<usize> = lines
        .iter()
        .enumerate()
        .filter(|(_, l)| l.kind != DiffKind::Ctx)
        .map(|(i, _)| i)
        .collect();
    if changes.is_empty() {
        return if lines.is_empty() {
            Vec::new()
        } else {
            vec![(0, lines.len())]
        };
    }
    let mut ranges = Vec::new();
    let (mut first, mut last) = (changes[0], changes[0]);
    for &idx in &changes[1..] {
        if idx - last - 1 > CONTEXT * 2 {
            ranges.push((
                first.saturating_sub(CONTEXT),
                (last + CONTEXT + 1).min(lines.len()),
            ));
            first = idx;
        }
        last = idx;
    }
    ranges.push((
        first.saturating_sub(CONTEXT),
        (last + CONTEXT + 1).min(lines.len()),
    ));
    ranges
}

/// Rebuild `after` content keeping only `keep` hunks of the
/// `before`→`after` diff: rejected hunks fall back to their
/// `before` lines (deletions restored, additions dropped), kept
/// hunks take their `after` lines. Returns `Err` on an
/// out-of-range keep index. The result is `None` only when the
/// kept side is empty and the baseline is a creation (`before`
/// absent) — the journal's delete spelling; an edit whose kept
/// content is empty yields `Some("")` (an empty file), never a
/// delete. A trailing newline survives iff the last emitted line
/// came from a side that carries one.
fn rebuild_partial(
    before: Option<&str>,
    after: Option<&str>,
    keep: &[usize],
) -> Result<Option<String>, String> {
    let before_lines = split_lines(before);
    let after_lines = split_lines(after);
    let lines = diff_lines(&before_lines, &after_lines);
    let ranges = hunk_ranges(&lines);
    for &idx in keep {
        if idx >= ranges.len() {
            return Err(format!(
                "keepHunks index {idx} out of range (record diff has {} hunks)",
                ranges.len()
            ));
        }
    }
    if before == after {
        // No net diff (should not be journalled): staging the
        // baseline is a no-op for both outcomes.
        return Ok(before.map(str::to_owned));
    }
    if keep.len() == ranges.len() && !ranges.is_empty() {
        return Ok(after.map(str::to_owned));
    }
    let keep_set: std::collections::HashSet<usize> = keep.iter().copied().collect();
    // Walk the FULL diff (hunk ranges overlap in at most their
    // shared context, so concatenating ranges would duplicate or
    // drop unchanged lines between hunks). Hunk k covers
    // `lines[ranges[k]]`; lines outside every range are unchanged
    // context and always kept.
    let mut hunk_of: Vec<Option<usize>> = vec![None; lines.len()];
    for (hunk_idx, &(start, end)) in ranges.iter().enumerate() {
        for slot in hunk_of.iter_mut().take(end).skip(start) {
            *slot = Some(hunk_idx);
        }
    }
    let mut out: Vec<String> = Vec::new();
    let mut last_from_after: Option<bool> = None;
    for (idx, line) in lines.iter().enumerate() {
        let kept = hunk_of[idx].is_none_or(|h| keep_set.contains(&h));
        match line.kind {
            DiffKind::Ctx => {
                out.push(line.text.clone());
                last_from_after = Some(false);
            }
            DiffKind::Del if !kept => {
                out.push(line.text.clone());
                last_from_after = Some(false);
            }
            DiffKind::Del => last_from_after = Some(true),
            DiffKind::Add if kept => {
                out.push(line.text.clone());
                last_from_after = Some(true);
            }
            DiffKind::Add => {}
        }
    }
    if out.is_empty() {
        return Ok(if before.is_none() {
            None
        } else {
            Some(String::new())
        });
    }
    let trailing = match last_from_after {
        Some(true) => has_trailing_newline(after),
        _ => has_trailing_newline(before),
    };
    let mut text = out.join("\n");
    if trailing {
        text.push('\n');
    }
    Ok(Some(text))
}

/// `code_stage_hunks` core: load the addressed journal record
/// (account/root fencing identical to the other journal commands),
/// recompute its line diff, rebuild the `after` side keeping only
/// `keep_hunks`, and re-stage through the journal as the record's
/// next revision — the working file is never touched. An empty
/// `keep_hunks` stages the baseline (all hunks rejected), which the
/// journal honestly drops as a no-op; the returned revision is the
/// revision the dropped record would have carried.
pub(crate) fn stage_hunks_inner(
    account: &str,
    root: &Path,
    journal_dir: &Path,
    id: &str,
    revision: u64,
    keep_hunks: &[usize],
) -> CmdResult<StageHunksResultDto> {
    require_account(account)?;
    let root = validate_root_dir(root)?;
    let mut handle =
        JournalHandle::open(journal_dir, account, &root).map_err(|e| e.to_string())?;
    let edit = handle
        .edits()
        .iter()
        .find(|e| e.id == id)
        .cloned()
        .ok_or_else(|| not_found_error(id))?;
    if edit.revision != revision {
        return Err(stale_revision_error(id, revision, edit.revision));
    }
    if edit.phase != Phase::Proposed {
        return Err(format!("edit {id:?} is {:?} (expected proposed)", edit.phase));
    }
    let rebuilt = rebuild_partial(edit.before.as_deref(), edit.after.as_deref(), keep_hunks)?;
    let bumped = revision
        .checked_add(1)
        .ok_or_else(|| format!("edit {id:?} revision overflow"))?;
    if rebuilt.as_deref() == edit.after.as_deref() {
        // Keeping every hunk (or a no-net-diff record): nothing to
        // stage; the record stands at its current revision.
        return Ok(StageHunksResultDto {
            id: id.to_owned(),
            revision,
        });
    }
    let outcome =
        redchats_code_review::stage_document(&root, &mut handle, id, &edit.path, rebuilt)
            .map_err(|e| e.to_string())?;
    let new_revision = match outcome {
        redchats_code_review::StageOutcome::Created => handle
            .edits()
            .iter()
            .find(|e| e.id == id)
            .map(|e| e.revision)
            .unwrap_or(bumped),
        redchats_code_review::StageOutcome::Chained { revision: rev } => rev,
        // Staged back to baseline: the record is dropped (journal
        // no-op semantics); report the would-be revision.
        redchats_code_review::StageOutcome::Dropped => bumped,
    };
    Ok(StageHunksResultDto {
        id: id.to_owned(),
        revision: new_revision,
    })
}

#[tauri::command]
pub fn code_stage_hunks(
    app: AppHandle,
    account: String,
    root: String,
    id: String,
    revision: u64,
    keep_hunks: Vec<usize>,
) -> CmdResult<StageHunksResultDto> {
    let dir = files::journal_dir(&app)?;
    stage_hunks_inner(&account, Path::new(&root), &dir, &id, revision, &keep_hunks)
}

#[cfg(test)]
mod tests;
