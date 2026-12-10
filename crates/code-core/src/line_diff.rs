//! Shared line diff and hunk grouping for workspace change reviews.

/// One line of the LCS line diff (frontend `diffLines.ts` semantics:
/// `del` wins ties over `add`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DiffKind {
    Ctx,
    Del,
    Add,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiffLine {
    pub kind: DiffKind,
    pub text: String,
    pub old_index: Option<usize>,
    pub new_index: Option<usize>,
}

/// Split content into lines exactly like the frontend
/// (`splitContentLines`): `None`/empty → no lines; a trailing empty
/// fragment after a final newline is dropped.
pub fn split_lines(text: Option<&str>) -> Vec<String> {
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

/// Largest table the line-diff implementation allocates.
pub const MAX_DIFF_CELLS: usize = 1_000_001;

/// LCS line diff mirroring `diffContentLines` in
/// `src/code-mode/panes/diffLines.ts` field-for-field (including the
/// oversized fallback: every before line deleted, every after line
/// added), so hunk numbering here lines up with the frontend splits
/// in `hunkSplit.ts`. The DP table is built back-to-front and
/// walked with delete-on-tie, exactly as the TS does.
pub fn diff_lines(before: &[String], after: &[String]) -> Vec<DiffLine> {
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
pub fn hunk_ranges(lines: &[DiffLine]) -> Vec<(usize, usize)> {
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
