//! Discovery over project/user/bundled roots (project > user >
//! bundled; nearest scope wins on duplicate names) plus the strict
//! `SKILL.md` frontmatter parse shared with the load path.

use super::policy::SkillPolicy;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

/// Skill bundle file name inside each skill directory.
pub const SKILL_FILE: &str = "SKILL.md";
/// Summary description cap (chars); bodies are never capped here.
pub const DESCRIPTION_CAP_CHARS: usize = 500;

/// Discovery root a skill was found under (precedence project >
/// user > bundled; nearest scope wins on duplicate names).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SkillScope {
    Project,
    User,
    Bundled,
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

pub(super) struct ParsedSkill {
    pub(super) name: String,
    pub(super) description: String,
    pub(super) policy: SkillPolicy,
    pub(super) body: String,
}

fn truncate_chars(text: &str, cap: usize) -> String {
    if text.chars().count() <= cap {
        return text.to_owned();
    }
    text.chars().take(cap).collect()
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
pub(super) fn parse_skill(text: &str) -> Result<ParsedSkill, String> {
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
pub(super) fn read_skill_file(path: &Path) -> Result<String, String> {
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
