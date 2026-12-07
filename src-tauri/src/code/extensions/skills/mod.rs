//! Skills registry (RP-U1; ref-13 pattern 3 split): Rust discovery
//! over project/user/bundled roots returning `{name, description,
//! path}` summaries; the session consumer (P8-7) renders the one
//! capped model-facing catalogue. Registry (here) != provider (body
//! re-read per load, never cached) != consumer (session). Policy is
//! data (`allowImplicitInvocation` / model-/user-invocable flags):
//! listed != loadable. Removed or fully non-invocable skills retire
//! loudly as explicit entries, never silent absence (pattern 4).

pub mod discovery;
pub mod load;
pub mod policy;
pub mod retire;

pub use discovery::{
    DESCRIPTION_CAP_CHARS, SKILL_FILE, SkillDiscovery, SkillRoots, SkillScope, SkillSummary,
    discover_at,
};
pub use load::{BODY_CAP_BYTES, Invoker, SkillBody, load_body};
pub use policy::SkillPolicy;
pub use retire::{RETIRED_NON_INVOCABLE, RETIRED_REMOVED, RetiredSkill, retire_loudly};

#[cfg(test)]
mod tests;
