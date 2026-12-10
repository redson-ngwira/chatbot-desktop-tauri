//! Collection scan shared by every search mode (RP-S3/SE-02, RP-U20,
//! RP-U21): overlay-first ordered sources, entry/byte/time caps,
//! binary isolation, partial-file listing. The matcher differs per
//! mode (literal substring / in-process regex / structural template);
//! exclusion, containment, caps, and retention are identical — the
//! gates run in [`crate::filter`] in front of this scan for all modes.

use crate::ast::{StructuralTemplate, is_bash_path};
use crate::filter::{IncludeFilter, LimitReason, OverlayEntry, WalkedFile};
use crate::search::{EXCERPT_CONTEXT_CHARS, MAX_EXCERPT_CHARS, SearchLimits, SearchMatch};
use std::collections::BTreeSet;
use std::fs;
use std::io::Read;
use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::time::Instant;

pub(crate) fn at_last_newline(bytes: &[u8]) -> &[u8] {
    bytes
        .iter()
        .rposition(|byte| *byte == b'\n')
        .map_or(&[], |index| &bytes[..index])
}

fn make_excerpt(line: &str, match_byte: usize) -> String {
    let match_char = line[..match_byte].chars().count();
    let start = match_char.saturating_sub(EXCERPT_CONTEXT_CHARS);
    let text: String = line.chars().skip(start).take(MAX_EXCERPT_CHARS).collect();
    text.trim().to_owned()
}

/// Per-mode matcher. Literal is the default (SE-04); Regex is the
/// opt-in linear-time engine (RP-U20); Structural is the one pinned
/// bash grammar template (RP-U21).
pub(crate) enum Matcher {
    Literal,
    Regex(regex::Regex),
    Structural(StructuralTemplate),
}

impl Matcher {
    /// First match byte offset within one line (literal/regex modes).
    fn find_in_line(&self, query: &str, line: &str) -> Option<usize> {
        match self {
            Matcher::Literal => line.find(query),
            Matcher::Regex(regex) => regex.find(line).map(|found| found.start()),
            Matcher::Structural(_) => None,
        }
    }
}

pub(crate) struct Collector<'a> {
    pub(crate) query: &'a str,
    pub(crate) matcher: Matcher,
    pub(crate) include: &'a IncludeFilter,
    pub(crate) limits: &'a SearchLimits,
    pub(crate) cancel: &'a AtomicBool,
    pub(crate) deadline: Instant,
    pub(crate) stored: Vec<SearchMatch>,
    pub(crate) total_matches: usize,
    pub(crate) total_bytes: u64,
    pub(crate) partial_files: BTreeSet<String>,
    pub(crate) reasons: BTreeSet<LimitReason>,
}

impl Collector<'_> {
    fn check_timeout(&mut self) -> Result<bool, crate::search::SearchError> {
        crate::search::check_cancel(self.cancel)?;
        if Instant::now() >= self.deadline {
            self.reasons.insert(LimitReason::Timeout);
            return Ok(true);
        }
        Ok(false)
    }

    fn charge(&mut self, bytes: u64) -> bool {
        if bytes > self.limits.max_total_bytes.saturating_sub(self.total_bytes) {
            self.reasons.insert(LimitReason::TotalBytesCap);
            return false;
        }
        self.total_bytes += bytes;
        true
    }

    fn push_limited(&mut self, stored_here: &mut usize, hit: SearchMatch) {
        self.total_matches += 1;
        if *stored_here < self.limits.max_matches_per_file {
            *stored_here += 1;
            self.stored.push(hit);
        } else {
            self.reasons.insert(LimitReason::PerFileCap);
        }
    }

    fn scan(&mut self, posix: &str, text: &str, proposed: bool) {
        if let Matcher::Structural(template) = &mut self.matcher {
            if !is_bash_path(posix) {
                return;
            }
            let mut stored_here = 0usize;
            for hit in template.matches_in(text) {
                self.push_limited(
                    &mut stored_here,
                    SearchMatch {
                        path: posix.to_owned(),
                        line: hit.line,
                        column: hit.column,
                        excerpt: hit.excerpt,
                        proposed,
                    },
                );
            }
            return;
        }
        let mut stored_here = 0usize;
        for (index, line) in text.lines().enumerate() {
            let Some(byte_pos) = self.matcher.find_in_line(self.query, line) else {
                continue;
            };
            self.push_limited(
                &mut stored_here,
                SearchMatch {
                    path: posix.to_owned(),
                    line: index + 1,
                    column: line[..byte_pos].chars().count() + 1,
                    excerpt: make_excerpt(line, byte_pos),
                    proposed,
                },
            );
        }
    }

    /// True = stop all remaining collection.
    pub(crate) fn scan_overlay(
        &mut self,
        entry: &OverlayEntry,
    ) -> Result<bool, crate::search::SearchError> {
        if self.check_timeout()? {
            return Ok(true);
        }
        if !self.include.matches(&entry.relative) {
            return Ok(false);
        }
        if !self.charge(entry.content.len() as u64) {
            return Ok(true);
        }
        let text: &str = if entry.content.len() as u64 > self.limits.max_file_bytes {
            self.reasons.insert(LimitReason::FileBytesCap);
            self.reasons.insert(LimitReason::PartialFiles);
            self.partial_files.insert(entry.posix.clone());
            std::str::from_utf8(at_last_newline(entry.content.as_bytes())).unwrap_or_default()
        } else {
            &entry.content
        };
        self.scan(&entry.posix, text, true);
        Ok(false)
    }

    /// True = stop all remaining collection.
    pub(crate) fn scan_disk(
        &mut self,
        root: &Path,
        file: &WalkedFile,
        shadowed: &BTreeSet<String>,
    ) -> Result<bool, crate::search::SearchError> {
        if shadowed.contains(&file.posix)
            || self.check_timeout()?
            || !self.include.matches(&file.relative)
        {
            return Ok(
                self.reasons.contains(&LimitReason::Timeout) && !shadowed.contains(&file.posix)
            );
        }
        let Ok(target) = redchats_code_core::resolve(root, &file.relative) else {
            return Ok(false);
        };
        let Ok(metadata) = fs::symlink_metadata(target.path()) else { return Ok(false) };
        if !metadata.is_file() {
            return Ok(false);
        }
        let take = metadata.len().min(self.limits.max_file_bytes);
        if !self.charge(take) {
            return Ok(true);
        }
        let Ok(handle) = fs::File::open(target.path()) else {
            return Ok(false);
        };
        let mut bytes = Vec::new();
        if handle.take(take).read_to_end(&mut bytes).is_err() {
            return Ok(false);
        }
        let slice: &[u8] = if metadata.len() > take {
            self.partial_files.insert(file.posix.clone());
            self.reasons.insert(LimitReason::PartialFiles);
            if metadata.len() > self.limits.max_file_bytes {
                self.reasons.insert(LimitReason::FileBytesCap);
            }
            at_last_newline(&bytes)
        } else {
            &bytes
        };
        // Binary isolation: any NUL or non-UTF-8 content skips the
        // whole source; no other file is affected.
        if slice.contains(&0) {
            return Ok(false);
        }
        let Ok(text) = std::str::from_utf8(slice) else {
            return Ok(false);
        };
        self.scan(&file.posix, text, false);
        Ok(false)
    }
}
