//! Body loads: re-read per load, never cached, policy-gated.

use super::SkillSummary;
use super::discovery::{parse_skill, read_skill_file};
use std::path::Path;

/// Loaded body cap in bytes (char-boundary truncated).
pub const BODY_CAP_BYTES: usize = 65_536;

/// Who is asking to load a skill body.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Invoker {
    Model,
    User,
}

/// A loaded skill body (frontmatter stripped), re-read per load.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SkillBody {
    pub name: String,
    pub path: String,
    pub body: String,
}

fn truncate_bytes(text: &str, cap: usize) -> String {
    if text.len() <= cap {
        return text.to_owned();
    }
    let mut end = cap;
    while end > 0 && !text.is_char_boundary(end) {
        end -= 1;
    }
    text[..end].to_owned()
}

/// Load one skill body, re-reading the file on every call (no cache,
/// so edits surface on the next load). Policy gates the invoker:
/// listed != loadable.
pub fn load_body(summary: &SkillSummary, invoker: Invoker) -> Result<SkillBody, String> {
    let allowed = match invoker {
        Invoker::Model => summary.policy.allows_model_load(),
        Invoker::User => summary.policy.allows_user_load(),
    };
    if !allowed {
        return Err(format!(
            "skill {:?} is not invocable by {:?}",
            summary.name, invoker
        ));
    }
    let text = read_skill_file(Path::new(&summary.path))?;
    let parsed = parse_skill(&text).map_err(|e| format!("{}: {e}", summary.path))?;
    Ok(SkillBody {
        name: parsed.name,
        path: summary.path.clone(),
        body: truncate_bytes(&parsed.body, BODY_CAP_BYTES),
    })
}
