use std::{
    collections::BTreeMap,
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};

use ignore::{DirEntry, WalkBuilder};

mod path_filter;
pub use path_filter::excluded;

const MAX_ENTRIES: usize = 64_000;
const TOTAL_BYTES: u64 = 192 * 1024 * 1024;
const FILE_BYTES: u64 = 4 * 1024 * 1024;
const MAX_OUTPUT: usize = 11_900;
const TIMEOUT: Duration = Duration::from_secs(10);

fn inside(root: &Path, actual: &Path) -> bool {
    actual.strip_prefix(root).is_ok_and(|relative| {
        relative
            .iter()
            .all(|part| part.to_str().is_some_and(|name| !excluded(name)))
    })
}

pub fn read_prefix(root: &Path, target: &Path) -> Result<(String, bool), String> {
    let actual = target
        .canonicalize()
        .map_err(|_| "The requested file is unavailable.")?;
    let canonical_root = root
        .canonicalize()
        .map_err(|_| "The project folder is unavailable.")?;
    if !inside(&canonical_root, &actual)
        || !fs::symlink_metadata(target).is_ok_and(|meta| meta.is_file())
    {
        return Err("Choose a regular file inside the project.".into());
    }
    let file = File::open(actual).map_err(|error| error.to_string())?;
    let mut bytes = Vec::new();
    file.take(FILE_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| error.to_string())?;
    let partial = bytes.len() as u64 > FILE_BYTES;
    if partial {
        bytes.truncate(
            bytes[..FILE_BYTES as usize]
                .iter()
                .rposition(|byte| *byte == b'\n')
                .map_or(0, |end| end + 1),
        );
    }
    let text = String::from_utf8(bytes).map_err(|_| "Choose a UTF-8 text file.")?;
    if text.contains('\0') {
        return Err("Choose a text file.".into());
    }
    Ok((text, partial))
}

pub fn relative(root: &Path, file: &Path) -> Option<String> {
    file.strip_prefix(root)
        .ok()?
        .iter()
        .map(|part| part.to_str())
        .collect::<Option<Vec<_>>>()
        .map(|parts| parts.join("/"))
}

pub fn walk(root: &Path, start: &Path) -> impl Iterator<Item = DirEntry> {
    let base = root.to_path_buf();
    let scope = start.to_path_buf();
    WalkBuilder::new(root)
        .hidden(false)
        .parents(false)
        .git_global(false)
        .require_git(false)
        .follow_links(false)
        .max_depth(Some(32))
        .filter_entry(move |entry| {
            let path = entry.path();
            path == base
                || ((path.starts_with(&scope) || scope.starts_with(path))
                    && entry
                        .file_name()
                        .to_str()
                        .is_some_and(|name| !excluded(name)))
        })
        .build()
        .filter_map(Result::ok)
}

#[derive(Default)]
pub struct SearchResults {
    pub hits: Vec<SearchHit>,
    pub partial_files: Vec<String>,
    pub limited: bool,
    bytes: usize,
}

pub struct SearchHit {
    pub path: String,
    pub line: usize,
    pub excerpt: String,
    pub proposed: bool,
}

impl SearchHit {
    fn description(&self) -> String {
        let version = if self.proposed { " [proposed]" } else { "" };
        format!("{}:{}{version}: {}\n", self.path, self.line, self.excerpt)
    }
}

impl SearchResults {
    fn reserve(&mut self, bytes: usize) -> bool {
        if self.bytes + bytes > MAX_OUTPUT {
            return false;
        }
        self.bytes += bytes;
        true
    }

    fn text(&self) -> String {
        let mut output = String::new();
        for hit in &self.hits {
            output.push_str(&hit.description());
        }
        if self.hits.is_empty() {
            output.push_str("No matches found in the source searched.\n");
        }
        for path in &self.partial_files {
            output.push_str(&format!("[Only part of {path} was searched]\n"));
        }
        if self.limited {
            output.push_str("Search reached a safety limit. Narrow the directory or search phrase.\n");
        }
        output
    }
}

fn add_matches(
    out: &mut SearchResults,
    path: &str,
    source: &str,
    query: &str,
    proposed: bool,
    cancel: &AtomicBool,
) -> bool {
    for (index, line) in source.lines().enumerate() {
        if cancel.load(Ordering::Relaxed) {
            return true;
        }
        if let Some(column) = line.find(query) {
            // Keep the match visible even in source with very long lines.
            let mut begin = column.saturating_sub(100);
            while !line.is_char_boundary(begin) {
                begin += 1;
            }
            let excerpt: String = line[begin..].trim().chars().take(280).collect();
            let prefix = if begin == 0 { "" } else { "…" };
            let hit = SearchHit { path: path.to_owned(), line: index + 1, excerpt: format!("{prefix}{excerpt}"), proposed };
            if !out.reserve(hit.description().len()) {
                return true;
            }
            out.hits.push(hit);
        }
    }
    false
}

pub fn find(
    root: &Path,
    start: &Path,
    query: &str,
    overlay: &BTreeMap<PathBuf, String>,
    cancel: &AtomicBool,
) -> Result<SearchResults, String> {
    if !start.is_dir() && !start.is_file() && !overlay.keys().any(|file| file.starts_with(start)) {
        return Err("Choose an existing file, directory, or proposed path to search.".into());
    }
    let now = Instant::now();
    let root_canonical = root.canonicalize().map_err(|error| error.to_string())?;
    let mut out = SearchResults::default();
    let mut limited = overlay
        .iter()
        .filter(|(path, _)| path.starts_with(start))
        .any(|(path, source)| {
            relative(root, path)
                .is_some_and(|path| add_matches(&mut out, &path, source, query, true, cancel))
        });
    let mut remaining = TOTAL_BYTES;
    let selected_file = start.is_file().then_some(start);
    let explicit = selected_file
        .into_iter()
        .map(|file| (file.to_path_buf(), true));
    let entries = walk(root, start)
        .take(if selected_file.is_some() {
            0
        } else {
            MAX_ENTRIES + 1
        })
        .map(|entry| {
            (
                entry.path().to_path_buf(),
                entry.file_type().is_some_and(|kind| kind.is_file()),
            )
        });
    for (index, (file, is_file)) in explicit.chain(entries).enumerate() {
        if limited
            || index >= MAX_ENTRIES
            || now.elapsed() >= TIMEOUT
            || remaining == 0
            || cancel.load(Ordering::Relaxed)
        {
            limited = true;
            break;
        }
        if !is_file || overlay.contains_key(&file) {
            continue;
        }
        let Some(path) = relative(root, &file) else {
            continue;
        };
        let Ok(canonical) = file.canonicalize() else {
            continue;
        };
        if !inside(&root_canonical, &canonical) {
            continue;
        }
        let Ok(meta) = fs::symlink_metadata(&file) else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        let limit = remaining.min(FILE_BYTES);
        let Ok(input) = File::open(&canonical) else {
            continue;
        };
        let mut bytes = Vec::new();
        if input.take(limit).read_to_end(&mut bytes).is_err() {
            continue;
        }
        remaining -= bytes.len() as u64;
        let partial = meta.len() > bytes.len() as u64;
        if partial {
            // Drop the partial line and its potentially incomplete UTF-8 sequence.
            bytes.truncate(
                bytes
                    .iter()
                    .rposition(|byte| *byte == b'\n')
                    .map_or(0, |end| end + 1),
            );
        }
        let Ok(text) = std::str::from_utf8(&bytes) else {
            continue;
        };
        if !text.contains('\0') && add_matches(&mut out, &path, text, query, false, cancel) {
            limited = true;
            break;
        }
        if partial {
            let note = format!("[Only part of {path} was searched]\n");
            if !out.reserve(note.len()) {
                limited = true;
                break;
            }
            out.partial_files.push(path);
        }
    }
    if cancel.load(Ordering::Relaxed) {
        return Err("Search cancelled.".into());
    }
    out.limited = limited;
    Ok(out)
}

pub fn source(
    root: &Path,
    start: &Path,
    query: &str,
    overlay: &BTreeMap<PathBuf, String>,
    cancel: &AtomicBool,
) -> Result<String, String> {
    find(root, start, query, overlay, cancel).map(|results| results.text())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn searches_million_lines_and_reads_large_matching_file() {
        let fixture = tempfile::tempdir().unwrap();
        let root = fixture.path();
        let source = "let ordinary_variable = 13;\n".repeat(5_000);
        for index in 0..200 {
            fs::write(root.join(format!("module_{index:03}.rs")), &source).unwrap();
        }
        let expected = root.join("definition.rs");
        fs::write(&expected, format!("{source}fn distinctive_symbol() {{}}\n")).unwrap();
        fs::write(root.join(".gitignore"), "ignored.rs\n").unwrap();
        fs::write(root.join("ignored.rs"), "fn distinctive_symbol() {}\n").unwrap();
        let matches = super::source(
            root,
            root,
            "distinctive_symbol",
            &BTreeMap::new(),
            &AtomicBool::new(false),
        )
        .unwrap();
        assert!(matches.contains("definition.rs:5001: fn distinctive_symbol() {}"));
        assert!(!matches.contains("ignored.rs"));
        let (excerpt, partial) = read_prefix(root, &expected).unwrap();
        assert!(!partial);
        assert_eq!(
            excerpt.lines().nth(5000),
            Some("fn distinctive_symbol() {}")
        );
    }
}
