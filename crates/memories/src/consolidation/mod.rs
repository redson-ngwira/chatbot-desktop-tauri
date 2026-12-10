//! Memory consolidation: pure deduplication over a slice of memories.

use std::collections::HashSet;

use crate::store::Memory;

/// Normalize memory text for duplicate detection: lowercase, trimmed,
/// with every run of whitespace collapsed to a single space.
pub fn normalize_text(text: &str) -> String {
    text.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

/// Deduplicate `memories` by normalized text, keeping the earliest
/// copy (smallest `created_ms`; first encountered wins ties).
///
/// The result is sorted by `created_ms` ascending (insertion order
/// breaks ties). Pure: the input slice is not mutated.
pub fn consolidate(memories: &[Memory]) -> Vec<Memory> {
    let mut indexed: Vec<(usize, &Memory)> = memories.iter().enumerate().collect();
    indexed.sort_by(|(ai, a), (bi, b)| a.created_ms.cmp(&b.created_ms).then_with(|| ai.cmp(bi)));

    let mut seen: HashSet<String> = HashSet::new();
    let mut out = Vec::with_capacity(indexed.len());
    for (_, memory) in indexed {
        if seen.insert(normalize_text(&memory.text)) {
            out.push(memory.clone());
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mem(id: &str, text: &str, created_ms: u64) -> Memory {
        Memory {
            id: id.to_owned(),
            text: text.to_owned(),
            tags: Vec::new(),
            created_ms,
        }
    }

    #[test]
    fn dedupes_normalized_text_keeping_earliest() {
        let input = vec![
            mem("late", "  Prefers   DARK mode ", 300),
            mem("early", "prefers dark mode", 100),
            mem("other", "likes tabs", 200),
            mem("mid", "PREFERS DARK MODE", 200),
        ];
        let out = consolidate(&input);
        assert_eq!(
            out.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(),
            vec!["early", "other"],
            "earliest copy of each normalized text, sorted by created_ms"
        );
        // Input untouched (pure).
        assert_eq!(input.len(), 4);
    }

    #[test]
    fn empty_input_consolidates_to_empty() {
        assert!(consolidate(&[]).is_empty());
    }

    #[test]
    fn normalize_collapses_whitespace_and_case() {
        assert_eq!(normalize_text("  A\t b\n C  "), "a b c");
    }
}
