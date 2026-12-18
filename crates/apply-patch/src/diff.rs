//! Unified-diff parsing and exact application.

use crate::PatchError;

/// One line of the original (or resulting) content.
#[derive(Debug, Clone, PartialEq, Eq)]
struct SrcLine {
    text: String,
    has_newline: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum BodyKind {
    Context,
    Removed,
    Added,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct BodyLine {
    kind: BodyKind,
    text: String,
    /// Set when the line is followed by `\ No newline at end of file`.
    no_newline: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Hunk {
    old_start: usize,
    old_count: usize,
    new_start: usize,
    new_count: usize,
    lines: Vec<BodyLine>,
}

fn malformed(detail: impl Into<String>) -> PatchError {
    PatchError::MalformedPatch {
        detail: detail.into(),
    }
}

/// Apply a unified diff to `original`, returning the patched content.
///
/// * One or more `---`/`+++` file sections are required (headers are
///   validated present). Sections naming distinct files yield
///   [`PatchError::MultipleFiles`]; sections naming the same file
///   (after stripping a leading `a/`/`b/` prefix) apply sequentially.
///   Preamble lines such as `diff --git ...` and `index ...` before a
///   `---` header are skipped.
/// * Hunks (`@@ -a[,n] +b[,n] @@`) are matched **exactly** at their
///   stated `-a` offset — no fuzz. A `+b` that disagrees with `-a`
///   plus the drift accumulated from earlier hunks is an error.
/// * `\ No newline at end of file` after a line is a flag on that
///   line: if it marks the final output line, the result has no
///   trailing newline; on any non-final line the patch is malformed.
///   The marker does not participate in matching.
/// * Text is treated as LF-separated lines; a trailing `\r` on a
///   line is stripped (CRLF input is normalized to LF).
pub fn apply_unified_diff(original: &str, patch: &str) -> Result<String, PatchError> {
    if patch.trim().is_empty() {
        return Err(PatchError::EmptyPatch);
    }
    apply(original, patch, None)
}

/// Apply only a single reviewed file section, and require exact path and
/// end-of-line agreement. This route never performs creates or renames.
pub fn apply_review_patch(path: &str, original: &str, patch: &str) -> Result<String, PatchError> {
    let windows = crate::crlf_only(original);
    let normalized = original.replace("\r\n", "\n");
    if normalized.contains('\r') || (!windows && original.contains('\r')) {
        return Err(malformed(
            "Use edit_file for mixed or nonstandard line endings.",
        ));
    }
    if patch.contains('\0') || patch.replace("\r\n", "\n").contains('\r') {
        return Err(malformed("Invalid patch text."));
    }
    let result = apply(&normalized, patch, Some(path))?;
    Ok(if windows {
        result.replace('\n', "\r\n")
    } else {
        result
    })
}

fn apply(original: &str, patch: &str, target: Option<&str>) -> Result<String, PatchError> {
    let hunks = parse_patch(patch, target)?;
    let orig = split_original(original);
    let mut result: Vec<SrcLine> = Vec::with_capacity(orig.len());
    let mut orig_pos = 0usize;

    for (hunk_idx, hunk) in hunks.iter().enumerate() {
        // 0-based position in the original at which this hunk starts.
        // With old_count == 0 the hunk inserts *after* line old_start,
        // so its position is old_start itself (0 inserts at the top).
        let old_index = if hunk.old_count == 0 {
            hunk.old_start
        } else {
            hunk.old_start - 1
        };
        if old_index < orig_pos || old_index > orig.len() {
            return Err(PatchError::HunkOutOfRange {
                hunk: hunk_idx,
                line: hunk.old_start,
            });
        }
        // Symmetric 0-based position in the result: with
        // new_count == 0, new_start names the line *before* the gap.
        let new_index = if hunk.new_count == 0 {
            hunk.new_start
        } else {
            hunk.new_start - 1
        };
        while orig_pos < old_index {
            result.push(orig[orig_pos].clone());
            orig_pos += 1;
        }
        if new_index != result.len() {
            return Err(PatchError::HunkOutOfRange {
                hunk: hunk_idx,
                line: hunk.old_start,
            });
        }
        for body in &hunk.lines {
            match body.kind {
                BodyKind::Context | BodyKind::Removed => {
                    let found = orig.get(orig_pos);
                    match found {
                        Some(line)
                            if line.text == body.text
                                && (target.is_none() || line.has_newline != body.no_newline) => {}
                        _ => {
                            return Err(PatchError::ContextMismatch {
                                hunk: hunk_idx,
                                line: orig_pos + 1,
                                expected: body.text.clone(),
                                found: found.map(|line| line.text.clone()),
                            });
                        }
                    }
                    if body.kind == BodyKind::Context {
                        let mut line = orig[orig_pos].clone();
                        if body.no_newline {
                            line.has_newline = false;
                        }
                        result.push(line);
                    }
                    orig_pos += 1;
                }
                BodyKind::Added => {
                    result.push(SrcLine {
                        text: body.text.clone(),
                        has_newline: !body.no_newline,
                    });
                }
            }
        }
    }
    result.extend_from_slice(&orig[orig_pos..]);
    // A missing newline is only meaningful on the final line. A
    // marked (or originally unterminated) line followed by more
    // output would silently join two lines, so reject it.
    let last = result.len().saturating_sub(1);
    if result[..last].iter().any(|line| !line.has_newline) {
        return Err(malformed(
            "'\\ No newline at end of file' marker on a non-final line",
        ));
    }
    Ok(reconstruct(&result))
}

fn split_original(original: &str) -> Vec<SrcLine> {
    if original.is_empty() {
        return Vec::new();
    }
    let ends_with_newline = original.ends_with('\n');
    let mut parts: Vec<&str> = original.split('\n').collect();
    if ends_with_newline {
        parts.pop();
    }
    let n = parts.len();
    parts
        .into_iter()
        .enumerate()
        .map(|(i, part)| SrcLine {
            text: part.strip_suffix('\r').unwrap_or(part).to_owned(),
            has_newline: ends_with_newline || i + 1 < n,
        })
        .collect()
}

fn reconstruct(lines: &[SrcLine]) -> String {
    let mut out = String::new();
    for line in lines {
        out.push_str(&line.text);
        if line.has_newline {
            out.push('\n');
        }
    }
    out
}

fn is_header(line: &str, prefix: &str) -> bool {
    line == prefix
        || line
            .strip_prefix(prefix)
            .is_some_and(|rest| rest.starts_with(' ') || rest.starts_with('\t'))
}

/// Extract the path from a `---`/`+++` header line. Both the GNU form
/// (`--- path<TAB>timestamp`) and the git form (`--- a/path`) work.
fn header_path(line: &str, line_no: usize) -> Result<String, PatchError> {
    let rest = line[3..].trim_start_matches([' ', '\t']);
    let path = rest.split('\t').next().unwrap_or("").trim();
    if path.is_empty() {
        return Err(malformed(format!(
            "missing file path in header at patch line {line_no}"
        )));
    }
    Ok(path.to_owned())
}

/// Normalize a header path for same-file comparison: strip one
/// leading `a/` or `b/` (the git old/new prefix convention). The
/// `/dev/null` creation/deletion marker is returned unchanged.
fn normalize_path(path: &str) -> String {
    if path == "/dev/null" {
        return path.to_owned();
    }
    for prefix in ["a/", "b/"] {
        if let Some(stripped) = path.strip_prefix(prefix) {
            return stripped.to_owned();
        }
    }
    path.to_owned()
}

fn parse_range(token: &str, sign: char, line_no: usize) -> Result<(usize, usize), PatchError> {
    let err = |detail: &str| {
        malformed(format!(
            "{detail} in hunk header at patch line {line_no}: {token:?}"
        ))
    };
    let body = token
        .strip_prefix(sign)
        .ok_or_else(|| err("bad range sign"))?;
    let (start_s, count_s) = match body.split_once(',') {
        Some((s, c)) => (s, Some(c)),
        None => (body, None),
    };
    let start: usize = start_s.parse().map_err(|_| err("bad range start"))?;
    let count: usize = match count_s {
        Some(c) => c.parse().map_err(|_| err("bad range count"))?,
        None => 1,
    };
    if start == 0 && count > 0 {
        return Err(err("range start 0 requires count 0"));
    }
    Ok((start, count))
}

fn parse_hunk_header(line: &str, line_no: usize) -> Result<Hunk, PatchError> {
    let tokens: Vec<&str> = line.split_whitespace().collect();
    if tokens.len() < 4 || tokens[0] != "@@" || tokens[3] != "@@" {
        return Err(malformed(format!(
            "malformed @@ hunk header at patch line {line_no}: {line:?}"
        )));
    }
    let (old_start, old_count) = parse_range(tokens[1], '-', line_no)?;
    let (new_start, new_count) = parse_range(tokens[2], '+', line_no)?;
    Ok(Hunk {
        old_start,
        old_count,
        new_start,
        new_count,
        lines: Vec::new(),
    })
}

fn parse_patch(patch: &str, target: Option<&str>) -> Result<Vec<Hunk>, PatchError> {
    let lines: Vec<&str> = patch.lines().collect();
    let mut idx = 0usize;
    let mut hunks: Vec<Hunk> = Vec::new();
    let mut first_identity: Option<String> = None;

    while idx < lines.len() {
        if target.is_some() && (first_identity.is_some() || !is_header(lines[idx], "---")) {
            return Err(malformed(
                "Expected one file section with no preamble or extra lines.",
            ));
        }
        // Skip preamble (e.g. `diff --git ...`, `index ...`) up to the
        // next `---` header; a hunk seen here means headers are absent.
        let mut found = false;
        while idx < lines.len() {
            let line = lines[idx];
            if is_header(line, "---") {
                found = true;
                break;
            }
            if line.starts_with("@@") {
                return Err(malformed(format!(
                    "hunk header before ---/+++ file headers at patch line {}",
                    idx + 1
                )));
            }
            idx += 1;
        }
        if !found {
            break;
        }
        let old_path = header_path(lines[idx], idx + 1)?;
        idx += 1;
        if idx >= lines.len() || !is_header(lines[idx], "+++") {
            return Err(malformed(format!(
                "expected +++ header after --- {old_path} at patch line {}",
                idx + 1
            )));
        }
        let new_path = header_path(lines[idx], idx + 1)?;
        idx += 1;

        if let Some(path) = target {
            let exact = old_path == path && new_path == path;
            let prefixed = old_path.strip_prefix("a/") == Some(path)
                && new_path.strip_prefix("b/") == Some(path);
            if !exact && !prefixed {
                return Err(malformed("Patch headers must both name the reviewed path."));
            }
        }
        let identity = if new_path == "/dev/null" {
            normalize_path(&old_path)
        } else {
            normalize_path(&new_path)
        };
        match &first_identity {
            None => first_identity = Some(identity),
            Some(first) if *first != identity => {
                return Err(PatchError::MultipleFiles {
                    first: first.clone(),
                    second: identity,
                });
            }
            Some(_) => {}
        }

        // Hunks of this section, until the next file section or a
        // `diff --git` preamble line ends it.
        let section_hunks_start = hunks.len();
        while idx < lines.len() {
            let line = lines[idx];
            if is_header(line, "---") || line.starts_with("diff --git ") {
                break;
            }
            if !line.starts_with("@@") {
                // Before this section's first hunk, anything other
                // than a hunk header (including a mistyped `@ ...`
                // header) is malformed; after hunks, end the section
                // and let the outer loop treat it as preamble.
                if hunks.len() == section_hunks_start {
                    return Err(malformed(format!(
                        "expected @@ hunk header after +++ {new_path} at patch line {}: {line:?}",
                        idx + 1
                    )));
                }
                break;
            }
            let hunk_idx = hunks.len();
            let mut hunk = parse_hunk_header(line, idx + 1)?;
            idx += 1;
            parse_hunk_body(&lines, &mut idx, hunk_idx, &mut hunk, target.is_some())?;
            hunks.push(hunk);
        }
    }

    if hunks.is_empty() {
        return Err(match first_identity {
            Some(_) => PatchError::EmptyPatch,
            None => malformed("missing --- file header"),
        });
    }
    Ok(hunks)
}

fn parse_hunk_body(
    lines: &[&str],
    idx: &mut usize,
    hunk_idx: usize,
    hunk: &mut Hunk,
    strict: bool,
) -> Result<(), PatchError> {
    let (mut old_seen, mut new_seen) = (0usize, 0usize);
    while old_seen < hunk.old_count || new_seen < hunk.new_count {
        if *idx >= lines.len() {
            return Err(malformed(format!(
                "unexpected end of patch inside hunk {hunk_idx}"
            )));
        }
        let line = lines[*idx];
        let line_no = *idx + 1;
        if line.starts_with('\\') {
            return Err(malformed(format!(
                "'\\ No newline at end of file' without a preceding line at patch line {line_no}"
            )));
        }
        // An empty line inside a hunk is a context line with empty
        // text whose single leading space was trimmed in transit.
        let (kind, text) = if line.is_empty() {
            (BodyKind::Context, "")
        } else {
            match line.chars().next().expect("non-empty line") {
                ' ' => (BodyKind::Context, &line[1..]),
                '-' => (BodyKind::Removed, &line[1..]),
                '+' => (BodyKind::Added, &line[1..]),
                other => {
                    return Err(malformed(format!(
                        "unexpected line in hunk {hunk_idx} at patch line {line_no}: starts with {other:?}"
                    )));
                }
            }
        };
        match kind {
            BodyKind::Context => {
                if old_seen >= hunk.old_count || new_seen >= hunk.new_count {
                    return Err(malformed(format!(
                        "hunk {hunk_idx} has more context lines than its header counts"
                    )));
                }
                old_seen += 1;
                new_seen += 1;
            }
            BodyKind::Removed => {
                if old_seen >= hunk.old_count {
                    return Err(malformed(format!(
                        "hunk {hunk_idx} has more removed lines than its header counts"
                    )));
                }
                old_seen += 1;
            }
            BodyKind::Added => {
                if new_seen >= hunk.new_count {
                    return Err(malformed(format!(
                        "hunk {hunk_idx} has more added lines than its header counts"
                    )));
                }
                new_seen += 1;
            }
        }
        *idx += 1;
        // A `\ No newline at end of file` marker immediately after a
        // body line flags that line (including after the hunk's last
        // counted line, which the loop condition would otherwise miss).
        let mut no_newline = false;
        if *idx < lines.len() && lines[*idx].starts_with('\\') {
            if strict && lines[*idx] != r"\ No newline at end of file" {
                return Err(malformed("Invalid end-of-file marker."));
            }
            no_newline = true;
            *idx += 1;
        }
        hunk.lines.push(BodyLine {
            kind,
            text: text.to_owned(),
            no_newline,
        });
    }
    Ok(())
}
