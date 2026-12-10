//! Long-term agent memories and consolidation.
//!
//! [`MemoryStore`] is an in-memory store with blank-text rejection and
//! identical-text deduplication on add. [`consolidate`] is the pure
//! offline pass that merges memories differing only in case or
//! whitespace, keeping the earliest copy. Neither part does I/O;
//! persistence belongs to the caller.

pub mod consolidation;
pub mod store;

pub use consolidation::{consolidate, normalize_text};
pub use store::{Memory, MemoryError, MemoryStore, Result};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn add_rejects_blank_and_dedupes_identical_text() {
        let mut store = MemoryStore::new();
        assert!(matches!(
            store.add("   ", vec![], 1),
            Err(MemoryError::BlankText)
        ));
        assert_eq!(store.len(), 0);

        let first = store
            .add("Use dark mode", vec!["ui".to_owned()], 100)
            .unwrap();
        let again = store
            .add("Use dark mode", vec!["other".to_owned()], 200)
            .unwrap();
        assert_eq!(first, again, "identical text returns the existing id");
        assert_eq!(store.len(), 1);
        // The existing entry (and its tags) win.
        assert_eq!(store.get(&first).unwrap().tags, vec!["ui".to_owned()]);
    }

    #[test]
    fn search_is_case_insensitive_substring() {
        let mut store = MemoryStore::new();
        store.add("Prefers Dark Mode", vec![], 1).unwrap();
        store.add("likes light themes", vec![], 2).unwrap();
        let hits = store.search("dark");
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].text, "Prefers Dark Mode");
        assert!(store.search("  ").is_empty(), "blank query matches nothing");
        assert!(store.search("missing").is_empty());
    }

    #[test]
    fn by_tag_list_and_remove() {
        let mut store = MemoryStore::new();
        let a = store
            .add("one", vec!["x".to_owned(), "y".to_owned()], 100)
            .unwrap();
        let b = store.add("two", vec!["x".to_owned()], 300).unwrap();
        let c = store.add("three", vec![], 200).unwrap();

        assert_eq!(
            store
                .by_tag("x")
                .iter()
                .map(|m| m.id.as_str())
                .collect::<Vec<_>>(),
            vec![a.as_str(), b.as_str()]
        );
        // Newest-first: created 300, 200, 100.
        assert_eq!(
            store
                .list(0)
                .iter()
                .map(|m| m.id.as_str())
                .collect::<Vec<_>>(),
            vec![b.as_str(), c.as_str(), a.as_str()]
        );
        assert_eq!(store.list(2).len(), 2);
        assert_eq!(store.list(2)[0].id, b);

        assert!(store.remove(&b));
        assert!(!store.remove(&b), "second remove finds nothing");
        assert_eq!(store.len(), 2);
    }
}
