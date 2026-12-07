//! Retire-loudly diff: removed or fully non-invocable skills retire
//! as explicit entries, never silent absence.

use super::SkillSummary;
use serde::{Deserialize, Serialize};

/// Retirement reason: skill vanished from every root.
pub const RETIRED_REMOVED: &str = "removed";
/// Retirement reason: skill remains but neither invoker may load it.
pub const RETIRED_NON_INVOCABLE: &str = "non-invocable";

/// Explicit retirement entry for a removed/non-invocable skill.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RetiredSkill {
    pub name: String,
    pub path: String,
    /// `removed` | `non-invocable` (see constants).
    pub reason: String,
}

/// Retire-loudly diff (pattern 4): previous names missing from the
/// current catalogue retire as `removed`; names still listed but
/// invocable by nobody retire as `non-invocable`.
pub fn retire_loudly(previous: &[SkillSummary], current: &[SkillSummary]) -> Vec<RetiredSkill> {
    let mut out = Vec::new();
    for prev in previous {
        match current.iter().find(|c| c.name == prev.name) {
            None => out.push(RetiredSkill {
                name: prev.name.clone(),
                path: prev.path.clone(),
                reason: RETIRED_REMOVED.to_owned(),
            }),
            Some(cur) if !cur.policy.invocable_by_anyone() => out.push(RetiredSkill {
                name: cur.name.clone(),
                path: cur.path.clone(),
                reason: RETIRED_NON_INVOCABLE.to_owned(),
            }),
            Some(_) => {}
        }
    }
    out
}
