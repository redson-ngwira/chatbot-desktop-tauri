//! Bounded source reads for model turns. Other callers can still request a whole file.

use std::fs::{File, symlink_metadata};
use std::io::{self, BufRead, BufReader};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

use super::{ToolError, ToolHandlers};

const MAX_SCAN_BYTES: usize = 32 * 1024 * 1024;
const MAX_LINE_PREFIX_BYTES: usize = 8 * 1024;
const MAX_PAGE_CHARS: usize = 1_600;
const MAX_PAGE_LINES: u64 = 200;

impl ToolHandlers {
    pub(crate) fn read_source_page(
        &self,
        path: &str,
        start: Option<u64>,
        end: Option<u64>,
        cancel: &AtomicBool,
    ) -> Result<String, ToolError> {
        let start = start.unwrap_or(1).max(1);
        if end.is_some_and(|end| end < start) {
            return Err(invalid("The end line must be at or after the start line."));
        }
        let mut scan = self.open_source(path, cancel)?;
        scan.seek_line(start)?;
        render_page(&mut scan, start, end.unwrap_or(u64::MAX))
    }

    /// Read editor context around a search hit without loading the whole file.
    pub fn source_match_window(&self, path: &str, line: u64) -> Result<(u64, Vec<String>, bool), ToolError> {
        const CONTEXT_LINES: u64 = 25;
        if line == 0 {
            return Err(invalid("Choose a positive line number."));
        }
        let start = line.saturating_sub(CONTEXT_LINES).max(1);
        let cancel = AtomicBool::new(false);
        let mut scan = self.open_source(path, &cancel)?;
        scan.seek_line(start)?;
        let mut lines = Vec::new();
        let mut clipped = false;
        for _ in start..=line.saturating_add(CONTEXT_LINES) {
            let Some(text) = scan.next_line(true)? else { break };
            clipped |= scan.clipped_line;
            lines.push(text);
        }
        if (lines.len() as u64) <= line - start {
            return Err(invalid("This search result's line is beyond the end of the file."));
        }
        Ok((start, lines, clipped))
    }

    fn open_source<'a>(&self, path: &'a str, cancel: &'a AtomicBool) -> Result<SourceScan<'a>, ToolError> {
        let target = redchats_code_core::resolve(self.root(), Path::new(path))
            .map_err(|error| invalid(&error.to_string()))?;
        let on_io = |source: io::Error| {
            if source.kind() == io::ErrorKind::NotFound {
                ToolError::NotFound { path: path.to_owned() }
            } else {
                ToolError::Io { path: path.to_owned(), source }
            }
        };
        if !symlink_metadata(target.path()).map_err(on_io)?.is_file() {
            return Err(invalid("Choose a regular workspace file."));
        }
        let reader = BufReader::new(File::open(target.path()).map_err(on_io)?);
        Ok(SourceScan { reader, cancel, path, remaining: MAX_SCAN_BYTES, clipped_line: false })
    }
}

fn render_page(scan: &mut SourceScan<'_>, start: u64, end: u64) -> Result<String, ToolError> {
    let last = end.min(start.saturating_add(MAX_PAGE_LINES - 1));
    let mut content = String::new();
    let mut used = 0;
    let mut next = start;
    let mut clipped = false;
    let mut deferred_line = false;
    while next <= last {
        let Some(line) = scan.next_line(true)? else { break };
        let available = MAX_PAGE_CHARS - used;
        let chars = line.chars().count();
        if next != start && chars + 1 > available {
            deferred_line = true;
            break;
        }
        if next != start {
            content.push('\n');
            used += 1;
        }
        if chars > available {
            content.extend(line.chars().take(available));
            clipped = true;
        } else {
            content.push_str(&line);
            used += chars;
        }
        next += 1;
        if clipped {
            break;
        }
    }
    if next == start && !scan.has_more()? {
        return Ok(format!("(End of file before line {start}.)"));
    }
    let mut output = format!("Lines {start}–{}:\n{content}", next - 1);
    if clipped {
        output.push_str("\n(Long line clipped. Search for a specific part of this line before editing it.)");
    }
    // A line that did not fit has already been consumed from the local reader.
    // The follow-up request will start at its original line number.
    if next <= end && (deferred_line || scan.has_more()?) {
        output.push_str(&format!("\n(Continue with startLine: {next}.)"));
    }
    Ok(output)
}

struct SourceScan<'a> {
    reader: BufReader<File>,
    cancel: &'a AtomicBool,
    path: &'a str,
    remaining: usize,
    clipped_line: bool,
}

impl SourceScan<'_> {
    fn seek_line(&mut self, start: u64) -> Result<(), ToolError> {
        for previous in 1..start {
            if self.next_line(false)?.is_none() {
                return Err(invalid(&format!("Line {start} is beyond the end of the file ({} lines).", previous - 1)));
            }
        }
        Ok(())
    }

    fn io_error(&self, source: io::Error) -> ToolError {
        ToolError::Io { path: self.path.to_owned(), source }
    }

    fn has_more(&mut self) -> Result<bool, ToolError> {
        let result = self.reader.fill_buf().map(|buffer| !buffer.is_empty());
        result.map_err(|source| self.io_error(source))
    }

    fn next_line(&mut self, keep: bool) -> Result<Option<String>, ToolError> {
        self.clipped_line = false;
        let mut prefix = Vec::new();
        let mut started = false;
        let mut clipped = false;
        loop {
            if self.cancel.load(Ordering::Relaxed) {
                return Err(invalid("File read cancelled."));
            }
            let path = self.path;
            let buffer = self.reader.fill_buf()
                .map_err(|source| ToolError::Io { path: path.to_owned(), source })?;
            if buffer.is_empty() {
                if !started {
                    return Ok(None);
                }
                break;
            }
            if self.remaining == 0 {
                return Err(invalid("The requested read reached the 32 MiB source scan limit."));
            }
            let buffer = &buffer[..buffer.len().min(self.remaining)];
            let newline = buffer.iter().position(|byte| *byte == b'\n');
            let data = &buffer[..newline.unwrap_or(buffer.len())];
            if data.contains(&0) {
                return Err(invalid("This file contains binary data."));
            }
            if keep {
                let copy = data.len().min(MAX_LINE_PREFIX_BYTES - prefix.len());
                prefix.extend_from_slice(&data[..copy]);
                clipped |= copy < data.len();
            }
            let consumed = data.len() + usize::from(newline.is_some());
            self.reader.consume(consumed);
            self.remaining -= consumed;
            started = true;
            if newline.is_some() {
                break;
            }
        }
        if clipped {
            if let Err(error) = std::str::from_utf8(&prefix)
                && error.error_len().is_none()
            {
                prefix.truncate(error.valid_up_to());
            }
        } else if prefix.last() == Some(&b'\r') {
            prefix.pop();
        }
        self.clipped_line = clipped;
        String::from_utf8(prefix).map(Some).map_err(|_| invalid("This file is not valid UTF-8 text."))
    }
}

fn invalid(detail: &str) -> ToolError {
    ToolError::InvalidArgs { detail: detail.to_owned() }
}
