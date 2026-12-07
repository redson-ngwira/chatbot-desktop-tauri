//! Check planning and execution (RP-I8): catalog / prefix-pinned program
//! planning, catalog loading, and the sandboxed check runner.

use super::super::super::checks::{
    self, denial::RunFailure, output::OutputCapture, programs::PlannedCommand, snapshot,
};
use super::super::super::git;
use super::super::super::protocol::{CheckToolResult, SnapshotChangeDto};
use super::super::super::state::CodeState;
use super::CHECK_PREVIEW_BYTES;
use super::parse::RunProjectCommandArgs;
use super::sandbox::SandboxRequest;
use std::collections::HashMap;
use std::path::Path;

/// Plan a check: catalog entries carry fixed args; otherwise the token
/// resolves under canonical system prefixes only (RP-I8).
pub fn plan_check(
    catalog: &checks::programs::Catalog,
    args: &RunProjectCommandArgs,
) -> Result<PlannedCommand, String> {
    checks::programs::validate_args(&args.args).map_err(|e| e.to_string())?;
    if catalog.get(&args.program).is_some() {
        return checks::programs::plan(catalog, &args.program, &args.args)
            .map_err(|e| e.to_string());
    }
    let program = checks::programs::resolve_program(
        &args.program,
        &checks::programs::system_prefixes(),
        &checks::programs::is_executable_file,
    )
    .map_err(|e| e.to_string())?;
    Ok(PlannedCommand {
        program,
        args: args.args.clone(),
    })
}

/// Load trusted catalog text from `checks-catalog.txt` beside the journal
/// dir; absent file = empty catalog (host config only, never model output).
pub fn load_catalog(journal_dir: &Path) -> Result<checks::programs::Catalog, String> {
    let path = journal_dir.join("checks-catalog.txt");
    let text = match std::fs::read_to_string(&path) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Default::default()),
        Err(e) => {
            return Err(format!(
                "cannot read checks catalog {}: {e}",
                path.display()
            ));
        }
    };
    checks::programs::Catalog::parse(
        &text,
        &checks::programs::system_prefixes(),
        &checks::programs::is_executable_file,
    )
    .map_err(|e| e.to_string())
}

fn capture_git_changed(root: &Path) -> (Vec<snapshot::FileSnapshot>, Vec<String>) {
    let (mut snaps, mut errors) = (Vec::new(), Vec::new());
    for rel in git::summary::changed_paths(root).unwrap_or_default() {
        match snapshot::capture(root, Path::new(&rel)) {
            Ok(snap) => snaps.push(snap),
            Err(e) => errors.push(format!("{rel}: {e}")),
        }
    }
    (snaps, errors)
}

fn denial_wire(class: checks::denial::DenialClass) -> &'static str {
    match class {
        checks::denial::DenialClass::RunnerNeverRan => "runner-never-ran",
        checks::denial::DenialClass::ConfinementDenied => "confinement-denied",
        checks::denial::DenialClass::ProgramFailed => "program-failed",
        checks::denial::DenialClass::Unknown => "unknown",
    }
}

pub(super) fn run_check(
    state: &CodeState,
    root: &Path,
    planned: &PlannedCommand,
    writable: bool,
) -> Result<CheckToolResult, String> {
    let sandbox = state.sandbox();
    let report = checks::current_enforcement(sandbox.probe());
    if let Some(reason) = checks::check_refusal(&report) {
        return Err(reason);
    }
    let (before, mut snapshot_errors) = if writable {
        capture_git_changed(root)
    } else {
        (Vec::new(), Vec::new())
    };
    let output = sandbox.run(&SandboxRequest {
        root: root.to_path_buf(),
        program: planned.program.clone(),
        args: planned.args.clone(),
        writable,
    })?;
    let capture = OutputCapture::capture(
        output.exit_code,
        &output.stdout,
        &output.stderr,
        output.timed_out,
        output.cancelled,
    );
    let summary = checks::output::summarize(&capture, CHECK_PREVIEW_BYTES);
    let class_wire = match summary.class {
        checks::output::OutputClass::Passed => "passed",
        checks::output::OutputClass::Failed => "failed",
        checks::output::OutputClass::TimedOut => "timed-out",
        checks::output::OutputClass::Cancelled => "cancelled",
        checks::output::OutputClass::Unknown => "unknown",
    };
    let (denial_class, denial_snippet) = if summary.class == checks::output::OutputClass::Passed {
        (None, None)
    } else {
        let verdict = checks::denial::classify(&RunFailure {
            backend: report.backend,
            runner_started: output.runner_started,
            exit_code: output.exit_code,
            stdout: capture.stdout_text(),
            stderr: capture.stderr_text(),
        });
        (
            Some(denial_wire(verdict.class).to_owned()),
            Some(verdict.snippet),
        )
    };
    let mut changes = Vec::new();
    if writable {
        let (after, after_errors) = capture_git_changed(root);
        snapshot_errors.extend(after_errors);
        match snapshot::diff(&before, &after) {
            Ok(list) => {
                changes = list
                    .into_iter()
                    .map(|c| SnapshotChangeDto {
                        path: c.relative.to_string_lossy().into_owned(),
                        before_digest: c.before_digest,
                        after_digest: c.after_digest,
                    })
                    .collect()
            }
            Err(e) => snapshot_errors.push(e.to_string()),
        }
    }
    Ok(CheckToolResult {
        program: planned.program.to_string_lossy().into_owned(),
        args: planned.args.clone(),
        writable,
        exit_code: output.exit_code,
        class: class_wire.to_owned(),
        stdout_preview: summary.stdout_preview,
        stderr_preview: summary.stderr_preview,
        truncated: summary.truncated,
        omitted_bytes: summary.omitted_bytes,
        denial_class,
        denial_snippet,
        changes,
        snapshot_errors,
    })
}

/// Line-split mirror of the review hunk model's `splitLines`: LF split,
/// a final newline terminates the last line (no empty trailing line),
/// trailing CR (CRLF) normalised away. Empty text = no lines.
fn diff_lines(text: &str) -> Vec<&str> {
    if text.is_empty() {
        return Vec::new();
    }
    let mut parts: Vec<&str> = text.split('\n').collect();
    if parts.last().is_some_and(|p| p.is_empty()) {
        parts.pop();
    }
    parts
        .into_iter()
        .map(|l| l.strip_suffix('\r').unwrap_or(l))
        .collect()
}

/// Additive `+N −M` counts for one before/after pair (stage/apply tool
/// results and journal record views).
///
/// Algorithm: trim the common line prefix and common line suffix, then
/// take the line-multiset difference of the remaining middles —
/// `matched` pairs off equal lines (by occurrence count), `deletions =
/// old_middle − matched`, `additions = new_middle − matched`. `None`
/// is a create/delete side (empty line list); a side containing NUL is
/// binary and counts `0/0`, mirroring the review derivation's
/// never-fake-a-text-diff rule. On ordinary edits (inserts, deletes,
/// in-place line replacements) these totals equal the single review
/// hunk derivation's (`review/hunkModel.ts` `deriveHunks`
/// addedLines/deletedLines) — pinned by the fixtures below. A pure
/// reorder of lines inside the changed middle is the known divergence
/// case (multiset counts it as unchanged, LCS marks moved lines), so
/// counts are a row-summary stat, never a substitute for the hunks.
pub fn diff_counts(before: Option<&str>, after: Option<&str>) -> (u64, u64) {
    if before.is_some_and(|t| t.contains('\0')) || after.is_some_and(|t| t.contains('\0')) {
        return (0, 0);
    }
    let old = before.map_or_else(Vec::new, diff_lines);
    let new = after.map_or_else(Vec::new, diff_lines);
    let mut prefix = 0;
    while prefix < old.len().min(new.len()) && old[prefix] == new[prefix] {
        prefix += 1;
    }
    let mut suffix = 0;
    while suffix < old.len() - prefix
        && suffix < new.len() - prefix
        && old[old.len() - 1 - suffix] == new[new.len() - 1 - suffix]
    {
        suffix += 1;
    }
    let old_mid = &old[prefix..old.len() - suffix];
    let new_mid = &new[prefix..new.len() - suffix];
    let mut available: HashMap<&str, usize> = HashMap::new();
    for line in new_mid {
        *available.entry(line).or_default() += 1;
    }
    let mut matched = 0usize;
    for line in old_mid {
        if let Some(n) = available.get_mut(line)
            && *n > 0
        {
            *n -= 1;
            matched += 1;
        }
    }
    (
        (new_mid.len() - matched) as u64,
        (old_mid.len() - matched) as u64,
    )
}

#[cfg(test)]
mod diff_count_tests {
    use super::diff_counts;

    /// Fixtures mirror `review/hunkModel.ts` `deriveHunks` totals
    /// (addedLines/deletedLines) for the same pairs: in-place replace,
    /// pure insert, pure delete, create, delete-file, duplicate-line
    /// shrink, CRLF normalisation, and the binary (NUL) refusal.
    #[test]
    fn counts_match_review_hunk_totals_on_fixtures() {
        let cases: &[(Option<&str>, Option<&str>, u64, u64)] = &[
            (Some("a\nb\nc\n"), Some("a\nx\nc\n"), 1, 1),
            (Some("a\nc\n"), Some("a\nb\nc\n"), 1, 0),
            (Some("a\nb\nc\n"), Some("a\nc\n"), 0, 1),
            (None, Some("x\ny\n"), 2, 0),
            (Some("x\ny\n"), None, 0, 2),
            (Some("x\nx\nx\n"), Some("x\nx\n"), 0, 1),
            (Some("same\n"), Some("same\n"), 0, 0),
            (Some("a\r\nb\r\n"), Some("a\nb\nc\n"), 1, 0),
            (Some("a\0b\n"), Some("a\0c\n"), 0, 0),
            (Some(""), Some("new\n"), 1, 0),
            (
                Some("keep\nold1\nold2\nkeep2\n"),
                Some("keep\nnew1\nkeep2\n"),
                1,
                2,
            ),
        ];
        for (before, after, additions, deletions) in cases {
            assert_eq!(
                diff_counts(*before, *after),
                (*additions, *deletions),
                "before={before:?} after={after:?}"
            );
        }
    }
}
