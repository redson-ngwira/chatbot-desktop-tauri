//! Skills registry (RP-U1; ref-13 pattern 3 split): Rust discovery
//! over project/user/bundled roots returning `{name, description,
//! path}` summaries; the session consumer (P8-7) renders the one
//! capped model-facing catalogue. Registry (here) != provider (body
//! re-read per load, never cached) != consumer (session). Policy is
//! data (`allowImplicitInvocation` / model-/user-invocable flags):
//! listed != loadable. Removed or fully non-invocable skills retire
//! loudly as explicit entries, never silent absence (pattern 4).

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

/// Skill bundle file name inside each skill directory.
pub const SKILL_FILE: &str = "SKILL.md";
/// Summary description cap (chars); bodies are never capped here.
pub const DESCRIPTION_CAP_CHARS: usize = 500;
/// Loaded body cap in bytes (char-boundary truncated).
pub const BODY_CAP_BYTES: usize = 65_536;
/// Retirement reason: skill vanished from every root.
pub const RETIRED_REMOVED: &str = "removed";
/// Retirement reason: skill remains but neither invoker may load it.
pub const RETIRED_NON_INVOCABLE: &str = "non-invocable";

/// Discovery root a skill was found under (precedence project >
/// user > bundled; nearest scope wins on duplicate names).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SkillScope {
    Project,
    User,
    Bundled,
}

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

/// One cheap advertised summary; the body is paid for only on load.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillSummary {
    pub name: String,
    pub description: String,
    pub path: String,
    pub scope: SkillScope,
    pub policy: SkillPolicy,
}

/// Explicit retirement entry for a removed/non-invocable skill.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RetiredSkill {
    pub name: String,
    pub path: String,
    /// `removed` | `non-invocable` (see constants).
    pub reason: String,
}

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

/// The three discovery roots (innermost wins on duplicate names).
#[derive(Debug, Clone)]
pub struct SkillRoots {
    pub project: PathBuf,
    pub user: PathBuf,
    pub bundled: PathBuf,
}

/// Discovery outcome: valid summaries plus named refusals (an invalid
/// skill file is refused by name, never silently skipped).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SkillDiscovery {
    pub skills: Vec<SkillSummary>,
    pub refused: Vec<String>,
}

struct ParsedSkill {
    name: String,
    description: String,
    policy: SkillPolicy,
    body: String,
}

fn truncate_chars(text: &str, cap: usize) -> String {
    if text.chars().count() <= cap {
        return text.to_owned();
    }
    text.chars().take(cap).collect()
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

fn parse_bool(key: &str, value: &str, policy: &mut SkillPolicy) -> Result<(), String> {
    let flag = match value.trim().to_ascii_lowercase().as_str() {
        "true" => true,
        "false" => false,
        other => return Err(format!("invalid boolean for {key}: {other:?}")),
    };
    match key {
        "allow-implicit-invocation" | "allowImplicitInvocation" => {
            policy.allow_implicit_invocation = flag
        }
        "model-invocable" | "modelInvocable" => policy.model_invocable = flag,
        "user-invocable" | "userInvocable" => policy.user_invocable = flag,
        _ => {}
    }
    Ok(())
}

/// Parse `SKILL.md` text: `---` frontmatter (`name`, `description`,
/// optional policy flags) then the body. Refusals name the problem.
fn parse_skill(text: &str) -> Result<ParsedSkill, String> {
    let mut lines = text.splitn(2, "---\n");
    let head = lines.next();
    let rest = lines
        .next()
        .ok_or_else(|| "missing frontmatter".to_owned())?;
    if head != Some("") {
        return Err("missing frontmatter".to_owned());
    }
    let mut name: Option<String> = None;
    let mut description: Option<String> = None;
    let mut policy = SkillPolicy::default();
    let mut body_start: Option<usize> = None;
    let mut offset = 4usize; // past the opening "---\n"
    for line in rest.lines() {
        if line.trim() == "---" {
            body_start = Some(offset + line.len());
            break;
        }
        offset += line.len() + 1;
        let Some((key, value)) = line.split_once(':') else {
            return Err(format!("malformed frontmatter line: {line:?}"));
        };
        let (key, value) = (key.trim(), value.trim());
        match key {
            "name" => name = Some(value.to_owned()),
            "description" => description = Some(value.to_owned()),
            _ => parse_bool(key, value, &mut policy)?,
        }
    }
    let Some(start) = body_start else {
        return Err("unterminated frontmatter".to_owned());
    };
    let name = name.filter(|n| !n.is_empty()).ok_or("missing skill name")?;
    if name.contains('/') || name.contains('\\') {
        return Err(format!("invalid skill name: {name:?}"));
    }
    let description = description
        .filter(|d| !d.is_empty())
        .ok_or_else(|| format!("skill {name:?} is missing a description"))?;
    let mut body = &rest[start.saturating_sub(4)..];
    if let Some(stripped) = body.strip_prefix('\n') {
        body = stripped;
    }
    Ok(ParsedSkill {
        name,
        description,
        policy,
        body: body.to_owned(),
    })
}

/// Read one `SKILL.md` without following symlinks (canonical parent
/// must be its own directory, mirroring the instruction producer).
fn read_skill_file(path: &Path) -> Result<String, String> {
    let meta = fs::symlink_metadata(path)
        .map_err(|e| format!("skill file {} unreadable: {e}", path.display()))?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        return Err(format!(
            "skill file {} is not a regular file",
            path.display()
        ));
    }
    let canonical = path
        .canonicalize()
        .map_err(|e| format!("skill file {} unreadable: {e}", path.display()))?;
    let dir = path
        .parent()
        .ok_or_else(|| format!("skill file {} has no directory", path.display()))?;
    let canonical_dir = dir
        .canonicalize()
        .map_err(|e| format!("skill file {} unreadable: {e}", path.display()))?;
    if canonical.parent() != Some(canonical_dir.as_path()) {
        return Err(format!(
            "skill file {} escapes its directory",
            path.display()
        ));
    }
    let bytes = fs::read(&canonical)
        .map_err(|e| format!("skill file {} unreadable: {e}", path.display()))?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

fn scan_root(root: &Path, scope: SkillScope, refused: &mut Vec<String>) -> Vec<SkillSummary> {
    let mut out = Vec::new();
    let Ok(entries) = fs::read_dir(root) else {
        return out; // a missing root is an empty scope, not an error
    };
    let mut dirs: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect();
    dirs.sort();
    for dir in dirs {
        let file = dir.join(SKILL_FILE);
        if !file.exists() {
            continue;
        }
        match read_skill_file(&file).and_then(|text| parse_skill(&text)) {
            Ok(parsed) => out.push(SkillSummary {
                description: truncate_chars(&parsed.description, DESCRIPTION_CAP_CHARS),
                name: parsed.name,
                path: file.to_string_lossy().into_owned(),
                scope,
                policy: parsed.policy,
            }),
            Err(e) => refused.push(format!("{}: {e}", file.display())),
        }
    }
    out
}

/// Discover skills across the three roots; duplicate names resolve
/// project > user > bundled. Invalid files are refused by name.
pub fn discover_at(roots: &SkillRoots) -> SkillDiscovery {
    let mut refused = Vec::new();
    let mut by_name: BTreeMap<String, SkillSummary> = BTreeMap::new();
    for (root, scope) in [
        (&roots.bundled, SkillScope::Bundled),
        (&roots.user, SkillScope::User),
        (&roots.project, SkillScope::Project),
    ] {
        for skill in scan_root(root, scope, &mut refused) {
            by_name.insert(skill.name.clone(), skill);
        }
    }
    // Include the policy the summary file carried: re-read is avoided
    // here, but scan_root already parsed it into the summary.
    SkillDiscovery {
        skills: by_name.into_values().collect(),
        refused,
    }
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp(tag: &str) -> PathBuf {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-skills-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write_skill(root: &Path, name: &str, text: &str) {
        let dir = root.join(name);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join(SKILL_FILE), text).unwrap();
    }

    fn fixture(tag: &str) -> (PathBuf, SkillRoots) {
        let base = temp(tag);
        let roots = SkillRoots {
            project: base.join("project"),
            user: base.join("user"),
            bundled: base.join("bundled"),
        };
        for r in [&roots.project, &roots.user, &roots.bundled] {
            fs::create_dir_all(r).unwrap();
        }
        (base, roots)
    }

    #[test]
    fn three_root_discovery_precedence_and_named_refusal() {
        let (base, roots) = fixture("roots");
        write_skill(
            &roots.bundled,
            "shared",
            "---\nname: shared\ndescription: bundled copy\n---\nB\n",
        );
        write_skill(
            &roots.user,
            "shared",
            "---\nname: shared\ndescription: user copy\n---\nU\n",
        );
        write_skill(
            &roots.project,
            "shared",
            "---\nname: shared\ndescription: project copy\n---\nP\n",
        );
        write_skill(
            &roots.project,
            "broken",
            "---\nname: broken\n---\nno description\n",
        );
        let found = discover_at(&roots);
        assert_eq!(
            found.skills.len(),
            1,
            "later scopes win: {:?}",
            found.skills
        );
        assert_eq!(found.skills[0].description, "project copy");
        assert_eq!(found.skills[0].scope, SkillScope::Project);
        assert!(
            found
                .refused
                .iter()
                .any(|r| r.contains("broken") && r.contains("description")),
            "{:?}",
            found.refused
        );
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn listed_is_not_loadable_and_body_is_reread_per_load() {
        let (base, roots) = fixture("load");
        write_skill(
            &roots.project,
            "quiet",
            "---\nname: quiet\ndescription: model-hidden\nmodel-invocable: false\nuser-invocable: true\n---\nbody v1\n",
        );
        let found = discover_at(&roots);
        let summary = &found.skills[0];
        assert!(!summary.policy.model_invocable, "still listed");
        assert!(
            load_body(summary, Invoker::Model).is_err(),
            "model load refused"
        );
        assert_eq!(load_body(summary, Invoker::User).unwrap().body, "body v1\n");
        write_skill(
            &roots.project,
            "quiet",
            "---\nname: quiet\ndescription: model-hidden\nmodel-invocable: false\nuser-invocable: true\n---\nbody v2\n",
        );
        assert_eq!(
            load_body(summary, Invoker::User).unwrap().body,
            "body v2\n",
            "re-read, never cached"
        );
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn removal_and_non_invocable_retire_loudly() {
        let (base, roots) = fixture("retire");
        write_skill(
            &roots.project,
            "gone",
            "---\nname: gone\ndescription: will vanish\n---\nG\n",
        );
        write_skill(
            &roots.project,
            "dead",
            "---\nname: dead\ndescription: will lock\n---\nD\n",
        );
        let before = discover_at(&roots).skills;
        fs::remove_dir_all(roots.project.join("gone")).unwrap();
        write_skill(
            &roots.project,
            "dead",
            "---\nname: dead\ndescription: will lock\nmodel-invocable: false\nuser-invocable: false\n---\nD\n",
        );
        let after = discover_at(&roots).skills;
        let retired = retire_loudly(&before, &after);
        assert_eq!(retired.len(), 2, "{retired:?}");
        assert!(
            retired
                .iter()
                .any(|r| r.name == "gone" && r.reason == RETIRED_REMOVED)
        );
        assert!(
            retired
                .iter()
                .any(|r| r.name == "dead" && r.reason == RETIRED_NON_INVOCABLE)
        );
        // Empty current catalogue still retires every previous name.
        assert_eq!(retire_loudly(&before, &[]).len(), 2);
        let _ = fs::remove_dir_all(&base);
    }
}
