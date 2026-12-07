//! Policy-as-data invocation flags: listed != loadable.

use serde::{Deserialize, Serialize};

/// Policy-as-data invocation flags (Codex `allow_implicit_invocation`
/// plus the model/user pair). All default true.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillPolicy {
    pub allow_implicit_invocation: bool,
    pub model_invocable: bool,
    pub user_invocable: bool,
}

impl Default for SkillPolicy {
    fn default() -> Self {
        Self {
            allow_implicit_invocation: true,
            model_invocable: true,
            user_invocable: true,
        }
    }
}

impl SkillPolicy {
    /// Model may load the body (explicit invocation or `skill` tool).
    pub fn allows_model_load(&self) -> bool {
        self.model_invocable
    }
    /// User may invoke the skill (e.g. slash invocation).
    pub fn allows_user_load(&self) -> bool {
        self.user_invocable
    }
    /// Skill may appear in the implicit model-facing catalogue.
    pub fn implicit_for_model(&self) -> bool {
        self.allow_implicit_invocation && self.model_invocable
    }
    /// Neither invoker may load it (retire-loudly condition).
    pub fn invocable_by_anyone(&self) -> bool {
        self.model_invocable || self.user_invocable
    }
}
