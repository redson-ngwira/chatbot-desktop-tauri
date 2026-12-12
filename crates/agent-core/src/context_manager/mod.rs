//! context_manager — token accounting against a [`TokenBudget`].
//!
//! First slice is deliberately pure arithmetic: a documented
//! chars/4([`estimate_tokens`](ContextManager::estimate_tokens))
//! heuristic instead of a tokenizer, a narrow
//! [`used_tokens`](ContextManager::used_tokens) sum over message
//! content fields, and an 80%-of-limit compaction threshold. No
//! compaction itself happens here — that needs the run loop that
//! owns the messages in a later wave.

use redchats_protocol::{Message, TokenBudget};

/// Fraction of the budget limit above which compaction is advised:
/// strictly greater than 80% (exactly 80% does not trigger).
pub const COMPACT_THRESHOLD_FRACTION: f64 = 0.80;

/// Token-budget accounting for one conversation window.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ContextManager {
    pub budget: TokenBudget,
}

impl ContextManager {
    pub fn new(budget: TokenBudget) -> Self {
        Self { budget }
    }

    /// Heuristic token estimate: `ceil(chars / 4)`, counting Unicode
    /// scalar values, not bytes. This is the usual ~4-chars-per-token
    /// rule of thumb; it is *not* a tokenizer and will drift from any
    /// model's real tokenization (code, CJK text and whitespace-heavy
    /// text drift most). Empty text estimates to 0.
    pub fn estimate_tokens(text: &str) -> u64 {
        (text.chars().count() as u64).div_ceil(4)
    }

    /// Estimated tokens in a message list, summing only the
    /// content-ish fields of this slice: user `text`, assistant
    /// `text`, and tool `target` + `detail`. Every other field and
    /// variant (`verb`, `stat`, diff lines, plan/artifact rows,
    /// thought fields) contributes 0 here by design — widening the
    /// sum is a later-wave decision, made in this one place.
    pub fn used_tokens(messages: &[Message]) -> u64 {
        messages.iter().fold(0u64, |total, message| {
            // Saturating: a pathological history must not wrap the
            // estimate back under the compaction threshold.
            total.saturating_add(Self::message_tokens(message))
        })
    }

    /// `budget.used / budget.limit` for the limits recorded on this
    /// manager; 0.0 when the limit is 0 (avoids NaN/inf).
    pub fn usage_fraction(&self) -> f64 {
        fraction_of(self.budget.used, self.budget.limit)
    }

    /// Whether the recorded `budget.used` exceeds 80% of
    /// `budget.limit` (strictly; exactly 80% is false, and a 0 limit
    /// never triggers).
    pub fn should_compact(&self) -> bool {
        exceeds_threshold(self.budget.used, self.budget.limit)
    }

    /// [`usage_fraction`](Self::usage_fraction) computed from a
    /// message list instead of the recorded `budget.used`.
    pub fn usage_fraction_for_messages(&self, messages: &[Message]) -> f64 {
        fraction_of(Self::used_tokens(messages), self.budget.limit)
    }

    /// [`should_compact`](Self::should_compact) computed from a
    /// message list instead of the recorded `budget.used`.
    pub fn should_compact_messages(&self, messages: &[Message]) -> bool {
        exceeds_threshold(Self::used_tokens(messages), self.budget.limit)
    }

    /// Re-record `budget.used` from a message list, so the
    /// no-argument [`usage_fraction`](Self::usage_fraction) /
    /// [`should_compact`](Self::should_compact) reflect the messages.
    pub fn refresh_used(&mut self, messages: &[Message]) {
        self.budget.used = Self::used_tokens(messages);
    }

    fn message_tokens(message: &Message) -> u64 {
        match message {
            Message::User { text, .. } => Self::estimate_tokens(text),
            Message::Assistant { text, .. } => Self::estimate_tokens(text),
            Message::Tool { target, detail, .. } => Self::estimate_tokens(target)
                .saturating_add(detail.as_deref().map_or(0, Self::estimate_tokens)),
            Message::Plan { .. }
            | Message::ModeSwitch { .. }
            | Message::Build { .. }
            | Message::FilesChanged { .. }
            | Message::CanvasArtifact { .. }
            | Message::BrowserArtifact { .. } => 0,
        }
    }
}

/// Fraction used/limit, 0.0 for a 0 limit (see
/// [`ContextManager::usage_fraction`]).
fn fraction_of(used: u64, limit: u64) -> f64 {
    if limit == 0 {
        0.0
    } else {
        used as f64 / limit as f64
    }
}

/// Strictly-over-80% test in exact integer arithmetic
/// (`used * 100 > limit * 80`), so float rounding can never flip
/// the boundary case. u128 keeps the products overflow-free for
/// any u64 inputs.
fn exceeds_threshold(used: u64, limit: u64) -> bool {
    limit > 0 && (used as u128) * 100 > (limit as u128) * 80
}

#[cfg(test)]
mod tests {
    use super::*;

    fn user(text: &str) -> Message {
        Message::User {
            mode: None,
            id: "u".into(),
            text: text.into(),
        }
    }

    #[test]
    fn estimate_tokens_is_chars_div_4_rounded_up() {
        assert_eq!(ContextManager::estimate_tokens(""), 0);
        assert_eq!(ContextManager::estimate_tokens("a"), 1);
        assert_eq!(ContextManager::estimate_tokens("abcd"), 1);
        assert_eq!(ContextManager::estimate_tokens("abcde"), 2);
        assert_eq!(ContextManager::estimate_tokens("abcdefgh"), 2);
        assert_eq!(ContextManager::estimate_tokens("abcdefghi"), 3);
        // Counts chars, not bytes: é and the emoji are one char each.
        assert_eq!(ContextManager::estimate_tokens("héllo"), 2);
        assert_eq!(ContextManager::estimate_tokens("😀😀😀😀😀"), 2);
    }

    #[test]
    fn used_tokens_sums_user_assistant_text_and_tool_target_detail() {
        let messages = vec![
            user("abcd"), // 1
            Message::Assistant {
                id: "a".into(),
                text: "abcdefgh".into(), // 2
                thought_label: None,
                thought_body: None,
                worked_label: None,
            },
            Message::Tool {
                id: "t".into(),
                verb: "Edited".into(),
                target: "file.rs".into(), // 7 chars -> 2
                stat: None,
                detail: Some("12345".into()), // 5 chars -> 2
                diff: None,
                files: None,
                call_id: None,
                name: None,
                args_json: None,
            },
            // Outside the slice's summed fields: contributes 0.
            Message::Plan {
                id: "p".into(),
                title: "a long plan title".into(),
                summary: "a long plan summary".into(),
            },
        ];
        assert_eq!(ContextManager::used_tokens(&messages), 1 + 2 + 2 + 2);
        assert_eq!(ContextManager::used_tokens(&[]), 0);
    }

    #[test]
    fn usage_and_compaction_use_recorded_budget_strictly_over_80_percent() {
        let at_threshold = ContextManager::new(TokenBudget {
            limit: 100,
            used: 80,
        });
        assert_eq!(at_threshold.usage_fraction(), 0.8);
        assert!(
            !at_threshold.should_compact(),
            "exactly 80% must not trigger"
        );

        let over = ContextManager::new(TokenBudget {
            limit: 100,
            used: 81,
        });
        assert_eq!(over.usage_fraction(), 0.81);
        assert!(over.should_compact());

        let empty = ContextManager::new(TokenBudget { limit: 0, used: 5 });
        assert_eq!(empty.usage_fraction(), 0.0);
        assert!(!empty.should_compact(), "a 0 limit never triggers");

        let unused = ContextManager::new(TokenBudget { limit: 10, used: 0 });
        assert_eq!(unused.usage_fraction(), 0.0);
        assert!(!unused.should_compact());
    }

    #[test]
    fn messages_based_variants_and_refresh_used_agree() {
        // 400 chars -> 100 tokens against a limit of 100.
        let messages = vec![user(&"a".repeat(400))];
        let mut manager = ContextManager::new(TokenBudget {
            limit: 100,
            used: 0,
        });

        assert_eq!(manager.usage_fraction_for_messages(&messages), 1.0);
        assert!(manager.should_compact_messages(&messages));
        // The recorded budget is untouched until refresh.
        assert!(!manager.should_compact());

        manager.refresh_used(&messages);
        assert_eq!(manager.budget.used, 100);
        assert_eq!(manager.usage_fraction(), 1.0);
        assert!(manager.should_compact());
    }

    #[test]
    fn messages_at_exactly_threshold_do_not_compact() {
        // 320 chars -> 80 tokens against a limit of 100.
        let messages = vec![user(&"a".repeat(320))];
        let manager = ContextManager::new(TokenBudget {
            limit: 100,
            used: 0,
        });
        assert_eq!(manager.usage_fraction_for_messages(&messages), 0.8);
        assert!(!manager.should_compact_messages(&messages));
    }
}
