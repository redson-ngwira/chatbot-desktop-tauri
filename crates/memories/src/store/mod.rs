//! In-memory long-term memory store.

use serde::{Deserialize, Serialize};

/// One long-term memory. `created_ms` is caller-supplied epoch
/// milliseconds; this crate never reads the clock.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Memory {
    pub id: String,
    pub text: String,
    pub tags: Vec<String>,
    pub created_ms: u64,
}

/// Failures from [`MemoryStore::add`].
#[derive(Debug, thiserror::Error)]
pub enum MemoryError {
    #[error("memory text must not be blank")]
    BlankText,
}

/// Convenience alias for memory results.
pub type Result<T> = std::result::Result<T, MemoryError>;

/// A plain in-memory collection of [`Memory`] values.
///
/// Insertion order is preserved for iteration, search, and tag lookups;
/// [`MemoryStore::list`] is the one newest-first view. Persistence is a
/// caller's concern: this store intentionally does no I/O.
#[derive(Debug, Clone, Default)]
pub struct MemoryStore {
    memories: Vec<Memory>,
    next_id: u64,
}

impl MemoryStore {
    pub fn new() -> Self {
        Self {
            memories: Vec::new(),
            next_id: 1,
        }
    }

    /// Add a memory, returning its id.
    ///
    /// Blank (empty or whitespace-only) text is rejected. Adding text
    /// identical to an existing memory (compared after trimming) returns
    /// that existing memory's id and stores nothing new; the existing
    /// tags and timestamp win.
    pub fn add(
        &mut self,
        text: impl Into<String>,
        tags: Vec<String>,
        created_ms: u64,
    ) -> Result<String> {
        let text = text.into();
        let text = text.trim();
        if text.is_empty() {
            return Err(MemoryError::BlankText);
        }
        if let Some(existing) = self.memories.iter().find(|m| m.text == text) {
            return Ok(existing.id.clone());
        }
        let id = format!("mem-{}", self.next_id);
        self.next_id += 1;
        self.memories.push(Memory {
            id: id.clone(),
            text: text.to_owned(),
            tags,
            created_ms,
        });
        Ok(id)
    }

    /// Case-insensitive substring search over memory text, in insertion
    /// order. A blank query matches nothing.
    pub fn search(&self, query: &str) -> Vec<&Memory> {
        let needle = query.trim().to_lowercase();
        if needle.is_empty() {
            return Vec::new();
        }
        self.memories
            .iter()
            .filter(|m| m.text.to_lowercase().contains(&needle))
            .collect()
    }

    /// Memories carrying exactly `tag`, in insertion order.
    pub fn by_tag(&self, tag: &str) -> Vec<&Memory> {
        self.memories
            .iter()
            .filter(|m| m.tags.iter().any(|t| t == tag))
            .collect()
    }

    /// Memories newest-first (by `created_ms`; ties broken by later
    /// insertion first), limited to `limit` entries. `limit == 0` means
    /// no limit.
    pub fn list(&self, limit: usize) -> Vec<&Memory> {
        let mut indexed: Vec<(usize, &Memory)> = self.memories.iter().enumerate().collect();
        indexed
            .sort_by(|(ai, a), (bi, b)| b.created_ms.cmp(&a.created_ms).then_with(|| bi.cmp(ai)));
        let mut out: Vec<&Memory> = indexed.into_iter().map(|(_, m)| m).collect();
        if limit > 0 {
            out.truncate(limit);
        }
        out
    }

    /// All memories in insertion order.
    pub fn iter(&self) -> impl Iterator<Item = &Memory> {
        self.memories.iter()
    }

    /// Look up a memory by id.
    pub fn get(&self, id: &str) -> Option<&Memory> {
        self.memories.iter().find(|m| m.id == id)
    }

    /// Remove a memory by id; true if one was present.
    pub fn remove(&mut self, id: &str) -> bool {
        if let Some(index) = self.memories.iter().position(|m| m.id == id) {
            self.memories.remove(index);
            true
        } else {
            false
        }
    }

    pub fn len(&self) -> usize {
        self.memories.len()
    }

    pub fn is_empty(&self) -> bool {
        self.memories.is_empty()
    }
}
