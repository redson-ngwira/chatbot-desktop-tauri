//! Local incremental search index storage (RP-U19, SE-17): an
//! on-device derived cache under app-data (never in the workspace,
//! never synced, evictable whole — SE-12's server form rejected).
//! `index.txt`: magic header, FNV-1a fingerprint of the walked set,
//! one line per doc (path escaping; tokenizer-safe terms). Corrupt
//! files are quarantined and rebuilt; stale fingerprints labelled.
//! `notify` feeds only the coalescing invalidator (eng-10: no
//! re-indexing watcher); the query-time fingerprint is correctness.

use crate::filter::{LimitReason, WalkedFile, collect_candidates};
use crate::search::SearchLimits;
use std::collections::{BTreeMap, BTreeSet};
use std::fmt;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

pub const INDEX_FORMAT_VERSION: u32 = 1;
pub const INDEX_FILE_NAME: &str = "index.txt";
pub const INDEX_QUARANTINE_NAME: &str = "index.txt.corrupt";
/// Hard cap on a readable index file (corrupt/huge = quarantine).
pub const MAX_INDEX_BYTES: u64 = 64 * 1024 * 1024;
const INDEX_MAGIC: &str = "redchats-code-index-v1";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum IndexError {
    Io(String),
    Corrupt { reason: String },
    TooLarge { bytes: u64 },
}

impl fmt::Display for IndexError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io(message) => write!(f, "index io: {message}"),
            Self::Corrupt { reason } => write!(f, "index corrupt: {reason}"),
            Self::TooLarge { bytes } => write!(f, "index too large: {bytes} bytes"),
        }
    }
}

impl std::error::Error for IndexError {}

/// One indexed document: walked identity plus term frequencies.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IndexedDoc {
    pub posix: String,
    pub len: u64,
    pub mtime_secs: u64,
    pub terms: BTreeMap<String, u32>,
}

/// The persisted local index (derived state; always rebuildable).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LocalIndex {
    pub fingerprint: u64,
    pub docs: Vec<IndexedDoc>,
}

/// Freshness verdict for one query (SE-17/B10 labelling).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IndexState {
    /// Loaded index matched the current walk fingerprint.
    Fresh,
    /// Fingerprint differed; index rebuilt before answering.
    Rebuilt,
    /// Fingerprint differed and rebuild was impossible in budget;
    /// results come from the stale index and are labelled as such.
    StaleServed,
    /// Index file was corrupt, quarantined, and rebuilt.
    QuarantinedRebuilt,
}

fn fnv1a_update(mut hash: u64, bytes: &[u8]) -> u64 {
    for byte in bytes {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100_0000_01b3);
    }
    hash
}

/// FNV-1a fingerprint over walked identities (posix, len, mtime):
/// any add/remove/resize/touch changes it. Equality-only.
pub fn fingerprint_walk(files: &[WalkedFile]) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for file in files {
        let (len, mtime_secs) = file_identity(&file.absolute);
        hash = fnv1a_update(hash, file.posix.as_bytes());
        hash = fnv1a_update(hash, &len.to_le_bytes());
        hash = fnv1a_update(hash, &mtime_secs.to_le_bytes());
    }
    hash
}

fn file_identity(path: &Path) -> (u64, u64) {
    match fs::metadata(path) {
        Ok(meta) => {
            let mtime = meta
                .modified()
                .ok()
                .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
                .map_or(0, |dur| dur.as_secs());
            (meta.len(), mtime)
        }
        Err(_) => (0, 0),
    }
}

fn escape_path(posix: &str) -> String {
    posix
        .replace('\\', "\\\\")
        .replace('\t', "\\t")
        .replace('\n', "\\n")
}

fn unescape_path(escaped: &str) -> Result<String, IndexError> {
    let mut out = String::with_capacity(escaped.len());
    let mut chars = escaped.chars();
    while let Some(c) = chars.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        match chars.next() {
            Some('\\') => out.push('\\'),
            Some('t') => out.push('\t'),
            Some('n') => out.push('\n'),
            _ => {
                return Err(IndexError::Corrupt {
                    reason: "bad path escape".into(),
                });
            }
        }
    }
    Ok(out)
}

/// Serialise the index (owned format; terms are tokenizer-safe).
pub fn serialize_index(index: &LocalIndex) -> String {
    let mut out = format!(
        "{INDEX_MAGIC}\nversion={INDEX_FORMAT_VERSION}\nfingerprint={:016x}\n",
        index.fingerprint
    );
    for doc in &index.docs {
        let terms: Vec<String> = doc
            .terms
            .iter()
            .map(|(term, count)| format!("{term}:{count}"))
            .collect();
        out.push_str(&format!(
            "{}\t{}\t{}\t{}\n",
            escape_path(&doc.posix),
            doc.len,
            doc.mtime_secs,
            terms.join(",")
        ));
    }
    out
}

/// Parse an index file body. Any malformed line is `Corrupt`.
pub fn parse_index(text: &str) -> Result<LocalIndex, IndexError> {
    let corrupt = |reason: &str| IndexError::Corrupt {
        reason: reason.to_owned(),
    };
    let mut lines = text.lines();
    if lines.next() != Some(INDEX_MAGIC) {
        return Err(corrupt("bad magic"));
    }
    if lines.next() != Some(&format!("version={INDEX_FORMAT_VERSION}")) {
        return Err(corrupt("unsupported version"));
    }
    let fingerprint_line = lines.next().ok_or_else(|| corrupt("missing fingerprint"))?;
    let hex = fingerprint_line
        .strip_prefix("fingerprint=")
        .ok_or_else(|| corrupt("bad fingerprint line"))?;
    let fingerprint = u64::from_str_radix(hex, 16).map_err(|_| corrupt("bad fingerprint value"))?;
    let mut docs = Vec::new();
    for line in lines {
        if line.is_empty() {
            continue;
        }
        let parts: Vec<&str> = line.split('\t').collect();
        if parts.len() != 4 {
            return Err(corrupt("bad doc line"));
        }
        let posix = unescape_path(parts[0])?;
        let len: u64 = parts[1].parse().map_err(|_| corrupt("bad len"))?;
        let mtime_secs: u64 = parts[2].parse().map_err(|_| corrupt("bad mtime"))?;
        let mut terms = BTreeMap::new();
        if !parts[3].is_empty() {
            for pair in parts[3].split(',') {
                let (term, count) = pair.split_once(':').ok_or_else(|| corrupt("bad term"))?;
                let count: u32 = count.parse().map_err(|_| corrupt("bad term count"))?;
                terms.insert(term.to_owned(), count);
            }
        }
        docs.push(IndexedDoc {
            posix,
            len,
            mtime_secs,
            terms,
        });
    }
    Ok(LocalIndex { fingerprint, docs })
}

/// Move a corrupt index aside (`index.txt.corrupt` beside it) so the
/// evidence survives and the next build starts clean (S7-5).
pub fn quarantine_index(index_path: &Path) -> Result<PathBuf, IndexError> {
    let target = index_path.with_file_name(INDEX_QUARANTINE_NAME);
    let _ = fs::remove_file(&target);
    fs::rename(index_path, &target).map_err(|e| IndexError::Io(e.to_string()))?;
    Ok(target)
}

/// Load `index_path`: `Ok(None)` when absent. Corrupt or oversize
/// files are errors — the caller quarantines and rebuilds.
pub fn load_index(index_path: &Path) -> Result<Option<LocalIndex>, IndexError> {
    let meta = match fs::metadata(index_path) {
        Ok(meta) => meta,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(IndexError::Io(e.to_string())),
    };
    if meta.len() > MAX_INDEX_BYTES {
        return Err(IndexError::TooLarge { bytes: meta.len() });
    }
    let text = fs::read_to_string(index_path).map_err(|e| IndexError::Io(e.to_string()))?;
    parse_index(&text).map(Some)
}

/// Persist atomically enough for a derived cache (temp + rename).
pub fn save_index(index_path: &Path, index: &LocalIndex) -> Result<(), IndexError> {
    if let Some(parent) = index_path.parent() {
        fs::create_dir_all(parent).map_err(|e| IndexError::Io(e.to_string()))?;
    }
    let tmp = index_path.with_extension("txt.tmp");
    fs::write(&tmp, serialize_index(index)).map_err(|e| IndexError::Io(e.to_string()))?;
    fs::rename(&tmp, index_path).map_err(|e| IndexError::Io(e.to_string()))
}

/// Delete the index (+ quarantine) whole; true when a file existed.
/// This is the host-internal Delete-index path (SE-17): no command
/// pin exists for it, so registration stays with the bridge folder.
pub fn delete_index(index_path: &Path) -> bool {
    let mut removed = fs::remove_file(index_path).is_ok();
    let quarantine = index_path.with_file_name(INDEX_QUARANTINE_NAME);
    removed |= fs::remove_file(quarantine).is_ok();
    removed
}

/// Read one walked file's indexable text under the same caps and
/// binary isolation as search: over-cap/partial and NUL/non-UTF-8
/// sources are skipped (reported via `reasons` where they matter).
pub fn read_indexable(
    file: &WalkedFile,
    limits: &SearchLimits,
    reasons: &mut BTreeSet<LimitReason>,
) -> Option<String> {
    let metadata = fs::metadata(&file.absolute).ok()?;
    if metadata.len() > limits.max_file_bytes {
        reasons.insert(LimitReason::FileBytesCap);
        return None;
    }
    let bytes = fs::read(&file.absolute).ok()?;
    if bytes.len() as u64 > limits.max_file_bytes || bytes.contains(&0) {
        return None;
    }
    std::str::from_utf8(&bytes).ok().map(ToOwned::to_owned)
}

/// Build (or rebuild) the index over the walked candidate set,
/// reusing the exact walk/gates of literal search. Cancellation and
/// timeouts abort the build with the named search errors so callers
/// can fall back to a labelled stale index where one exists.
pub fn build_index(
    root: &Path,
    limits: &SearchLimits,
    cancel: &AtomicBool,
    deadline: Instant,
) -> Result<(LocalIndex, Vec<WalkedFile>, BTreeSet<LimitReason>), crate::search::SearchError> {
    let canonical =
        root.canonicalize()
            .map_err(|_| crate::search::SearchError::RootUnavailable {
                path: root.to_string_lossy().into_owned(),
            })?;
    if !canonical.is_dir() {
        return Err(crate::search::SearchError::RootNotDirectory {
            path: root.to_string_lossy().into_owned(),
        });
    }
    let walk = collect_candidates(&canonical, cancel, deadline, limits.max_entries)?;
    let mut reasons = walk.reasons;
    let fingerprint = fingerprint_walk(&walk.files);
    let mut docs = Vec::with_capacity(walk.files.len());
    for file in &walk.files {
        crate::search::check_cancel(cancel)?;
        if Instant::now() >= deadline {
            reasons.insert(LimitReason::Timeout);
            break;
        }
        let Some(text) = read_indexable(file, limits, &mut reasons) else {
            continue;
        };
        let (len, mtime_secs) = file_identity(&file.absolute);
        let mut terms: BTreeMap<String, u32> = BTreeMap::new();
        for token in tokenize(&text) {
            *terms.entry(token).or_default() += 1;
        }
        docs.push(IndexedDoc {
            posix: file.posix.clone(),
            len,
            mtime_secs,
            terms,
        });
    }
    Ok((LocalIndex { fingerprint, docs }, walk.files, reasons))
}

/// Code-aware tokenisation (SE-17/E05 §Modes): split on every
/// non-alphanumeric boundary, then split identifiers on `_`, on
/// lower→upper camel transitions, and on letter↔digit transitions;
/// lower-case; drop terms shorter than 2 chars. Deterministic, no
/// stemming/stopwords (code terms keep meaning short).
pub fn tokenize(text: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut current = String::new();
    let mut prev: Option<char> = None;
    let flush = |part: &mut String, out: &mut Vec<String>| {
        if part.chars().count() >= 2 {
            out.push(part.to_lowercase());
        }
        part.clear();
    };
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '_' || !c.is_alphanumeric() {
            flush(&mut current, &mut tokens);
            prev = None;
            continue;
        }
        // Camel boundaries: lower→upper; acronym→word (an upper run
        // followed by a lower splits before its last upper, via
        // lookahead); letter↔digit transitions.
        let next_is_lower = chars.peek().is_some_and(|n| n.is_lowercase());
        let boundary = prev.is_some_and(|p| {
            (p.is_lowercase() && c.is_uppercase())
                || (p.is_uppercase() && c.is_uppercase() && next_is_lower)
                || (p.is_alphabetic() && c.is_numeric())
                || (p.is_numeric() && c.is_alphabetic())
        });
        if boundary {
            flush(&mut current, &mut tokens);
        }
        current.push(c);
        prev = Some(c);
    }
    flush(&mut current, &mut tokens);
    tokens
}

/// Coalescing invalidation sink: any number of filesystem events
/// collapse into one dirty flag (eng-02's coalescing layer is the
/// asset; a bare watcher that re-indexes per event is rejected).
#[derive(Debug, Default)]
pub struct CoalescingInvalidator {
    dirty_paths: Mutex<BTreeSet<PathBuf>>,
}

impl CoalescingInvalidator {
    pub fn new() -> Self {
        Self::default()
    }

    /// Record one filesystem event (coalesced by path set).
    pub fn observe(&self, path: &Path) {
        if let Ok(mut dirty) = self.dirty_paths.lock() {
            dirty.insert(path.to_path_buf());
        }
    }

    pub fn is_dirty(&self) -> bool {
        self.dirty_paths.lock().is_ok_and(|dirty| !dirty.is_empty())
    }

    /// Drain the dirty set; true when anything was pending.
    pub fn take_dirty(&self) -> bool {
        match self.dirty_paths.lock() {
            Ok(mut dirty) => {
                let was = !dirty.is_empty();
                dirty.clear();
                was
            }
            Err(_) => false,
        }
    }
}

/// Live `notify` watcher feeding a [`CoalescingInvalidator`]. Dropping
/// it stops the watch. Spawn failure is a named error; callers ignore
/// the watcher and rely on the query-time fingerprint when absent.
pub struct IndexWatcher {
    /// Guard field: dropping it stops the watch.
    #[allow(dead_code)]
    watcher: notify::RecommendedWatcher,
    invalidator: Arc<CoalescingInvalidator>,
}

impl IndexWatcher {
    pub fn spawn(root: &Path, invalidator: Arc<CoalescingInvalidator>) -> Result<Self, String> {
        use notify::{RecursiveMode, Watcher as _};
        let sink = Arc::clone(&invalidator);
        let mut watcher =
            notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
                if let Ok(event) = event {
                    for path in event.paths {
                        sink.observe(&path);
                    }
                }
            })
            .map_err(|e| format!("index watcher unavailable: {e}"))?;
        watcher
            .watch(root, RecursiveMode::Recursive)
            .map_err(|e| format!("index watcher failed on {}: {e}", root.display()))?;
        Ok(Self {
            watcher,
            invalidator,
        })
    }

    pub fn invalidator(&self) -> &Arc<CoalescingInvalidator> {
        &self.invalidator
    }
}

impl std::fmt::Debug for IndexWatcher {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("IndexWatcher").finish_non_exhaustive()
    }
}

/// Seconds since epoch without a time crate.
pub fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |dur| dur.as_secs())
}
