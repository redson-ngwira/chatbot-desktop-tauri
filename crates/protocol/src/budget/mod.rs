//! Token-budget accounting DTO.
//!
//! Reserved seam: no bridge shape names a budget yet, so this module
//! carries only the minimal accounting record (`limit`/`used` token
//! counts) other waves will report against. It enforces nothing;
//! budget policy lives with the run loop that owns the counts.

use serde::{Deserialize, Serialize};

/// Token allowance and consumption for one run.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenBudget {
    pub limit: u64,
    pub used: u64,
}

impl TokenBudget {
    /// Tokens left before `used` reaches `limit` (saturating).
    pub const fn remaining(&self) -> u64 {
        self.limit.saturating_sub(self.used)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remaining_saturates_at_zero() {
        assert_eq!(TokenBudget { limit: 10, used: 4 }.remaining(), 6);
        assert_eq!(TokenBudget { limit: 4, used: 10 }.remaining(), 0);
    }
}
