//! Discovery of skills under a project root.
//!
//! Scans `<root>/.agents/skills`, `<root>/.cursor/skills`, then `<root>/.redchats/skills`.
//! On a frontmatter-name conflict the last location wins.
//! Shadowing by precedence is normal behaviour, not an issue.
//!
//! Subdirectories without a readable, valid `SKILL.md` are skipped and
//! reported as [`DiscoveryIssue`]s rather than failing the whole scan.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use crate::loading::{SKILL_FILENAME, load_skill};

/// Skill locations relative to a project root, in scan order.
pub const SKILL_ROOTS: [&str; 3] = [".agents/skills", ".cursor/skills", ".redchats/skills"];
pub const MAX_SKILL_BYTES: u64 = 256 * 1024;

/// Lightweight summary of a discovered skill (body not loaded).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SkillSummary {
    /// Frontmatter `name` (the `/name` invocation handle).
    pub name: String,
    /// Frontmatter `description`.
    pub description: String,
    /// Path of the skill's `SKILL.md` file.
    pub path: PathBuf,
    /// Directory containing the `SKILL.md` file.
    pub dir: PathBuf,
    /// Whether `disable-model-invocation: true` was set — such skills are
    /// discoverable but should only run when explicitly invoked.
    pub model_invocation_disabled: bool,
}

/// A non-fatal problem found while scanning one skill location.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiscoveryIssue {
    /// Path where the problem occurred (skill dir, `SKILL.md`, or skill root).
    pub path: PathBuf,
    /// Human-readable description of the problem.
    pub problem: String,
}

/// Outcome of a discovery scan: valid skills plus per-location issues.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct DiscoveryReport {
    /// Discovered skills, sorted by name. Name conflicts are resolved by
    /// scan precedence.
    pub skills: Vec<SkillSummary>,
    /// Problems encountered, in scan order.
    pub issues: Vec<DiscoveryIssue>,
}

impl DiscoveryReport {
    /// Whether no skills were discovered.
    pub fn is_empty(&self) -> bool {
        self.skills.is_empty()
    }
}

/// Discover skills under `root` (see module docs for precedence rules).
///
/// Missing skill roots are silently empty; unreadable roots and invalid
/// skill directories become [`DiscoveryIssue`]s.
pub fn discover(root: &Path) -> DiscoveryReport {
    let mut by_name: BTreeMap<String, SkillSummary> = BTreeMap::new();
    let mut issues = Vec::new();
    let Ok(root) = root.canonicalize() else { return DiscoveryReport::default() };
    for relative in SKILL_ROOTS {
        let Ok(location) = root.join(relative).canonicalize() else { continue };
        if location.starts_with(&root) {
            scan_root(&root.join(relative), &mut by_name, &mut issues);
        }
    }
    // Plugin skills: `.redchats/plugins/{local,cache}/<plugin>/skills`
    // (and one marketplace nesting level, mirrored in home_layout).
    for location in plugin_skill_roots(&root) {
        if let Ok(canonical) = location.canonicalize()
            && canonical.starts_with(&root)
        {
            scan_root(&location, &mut by_name, &mut issues);
        }
    }
    DiscoveryReport {
        skills: by_name.into_values().collect(),
        issues,
    }
}

/// `skills/` folders contributed by plugins under this root.
fn plugin_skill_roots(root: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for parent in [
        root.join(".redchats/plugins/local"),
        root.join(".redchats/plugins/cache"),
        root.join(".redchats/plugins"),
    ] {
        let Ok(entries) = fs::read_dir(&parent) else { continue };
        let mut subs: Vec<PathBuf> = entries.flatten()
            .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
            .map(|e| e.path())
            .collect();
        subs.sort();
        for sub in subs {
            out.push(sub.join("skills"));
            if let Ok(nested) = fs::read_dir(&sub) {
                let mut deeper: Vec<PathBuf> = nested.flatten()
                    .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
                    .map(|e| e.path().join("skills"))
                    .collect();
                deeper.sort();
                out.extend(deeper);
            }
        }
    }
    out
}

fn scan_root(
    skills_root: &Path,
    by_name: &mut BTreeMap<String, SkillSummary>,
    issues: &mut Vec<DiscoveryIssue>,
) {
    let entries = match fs::read_dir(skills_root) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return,
        Err(error) => {
            issues.push(DiscoveryIssue {
                path: skills_root.to_path_buf(),
                problem: format!("cannot read skills directory: {error}"),
            });
            return;
        }
    };
    let mut dirs: Vec<PathBuf> = Vec::new();
    for entry in entries {
        match entry {
            Ok(entry) => {
                let path = entry.path();
                if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
                    dirs.push(path);
                }
            }
            Err(error) => issues.push(DiscoveryIssue {
                path: skills_root.to_path_buf(),
                problem: format!("cannot read skills directory entry: {error}"),
            }),
        }
    }
    dirs.sort();
    for dir in dirs {
        let skill_file = dir.join(SKILL_FILENAME);
        if !fs::symlink_metadata(&skill_file).is_ok_and(|meta| meta.is_file() && meta.len() <= MAX_SKILL_BYTES) {
            let problem = if skill_file.exists() {
                format!("{SKILL_FILENAME} must be a regular file of at most {MAX_SKILL_BYTES} bytes")
            } else {
                format!("missing {SKILL_FILENAME}")
            };
            issues.push(DiscoveryIssue { path: dir.clone(), problem });
            continue;
        }
        match load_skill(&dir) {
            Ok(loaded) => {
                if loaded.name.len() > 64 || !crate::packaging::is_valid_skill_name(&loaded.name) {
                    issues.push(DiscoveryIssue { path: skill_file, problem: "invalid skill name".into() });
                    continue;
                }
                by_name.insert(
                    loaded.name.clone(),
                    SkillSummary {
                        name: loaded.name,
                        description: loaded.description,
                        path: loaded.path,
                        dir: loaded.dir,
                        model_invocation_disabled: loaded.model_invocation_disabled,
                    },
                );
            }
            Err(error) => issues.push(DiscoveryIssue {
                path: skill_file,
                problem: error.to_string(),
            }),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn write_skill(root: &Path, relative: &str, name: &str, description: &str) {
        let dir = root.join(relative).join(name);
        fs::create_dir_all(&dir).expect("mkdir skill");
        fs::write(
            dir.join(SKILL_FILENAME),
            format!("---\nname: {name}\ndescription: {description}\n---\nbody\n"),
        )
        .expect("write SKILL.md");
    }

    #[test]
    fn cursor_skills_win_over_agents_on_name_conflict() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let root = tmp.path();
        write_skill(root, ".agents/skills", "demo", "from agents");
        write_skill(root, ".agents/skills", "only-agents", "generic");
        write_skill(root, ".cursor/skills", "demo", "from cursor");

        let report = discover(root);
        assert!(report.issues.is_empty(), "{:?}", report.issues);
        let names: Vec<&str> = report.skills.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names, ["demo", "only-agents"]);
        let demo = &report.skills[0];
        assert_eq!(demo.description, "from cursor");
        assert!(demo.dir.ends_with(".cursor/skills/demo"));
    }

    #[test]
    fn invalid_dirs_become_issues_and_missing_roots_are_empty() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let root = tmp.path();
        assert_eq!(discover(root), DiscoveryReport::default());

        fs::create_dir_all(root.join(".agents/skills/no-file")).expect("mkdir");
        let broken = root.join(".agents/skills/broken");
        fs::create_dir_all(&broken).expect("mkdir broken");
        fs::write(
            broken.join(SKILL_FILENAME),
            "---\nname: broken\n---\nno description\n",
        )
        .expect("write broken skill");
        write_skill(root, ".agents/skills", "good", "fine");
        fs::write(root.join(".agents/skills/stray.txt"), "ignore me").expect("stray");

        let report = discover(root);
        assert_eq!(report.skills.len(), 1);
        assert_eq!(report.skills[0].name, "good");
        assert_eq!(report.issues.len(), 2, "{:?}", report.issues);
        assert!(
            report
                .issues
                .iter()
                .any(|i| i.problem.contains("missing SKILL.md"))
        );
        assert!(
            report
                .issues
                .iter()
                .any(|i| i.problem.contains("description"))
        );
    }

    #[test]
    fn plugin_skills_are_discovered_from_plugin_folders() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let root = tmp.path();
        write_skill(root, ".redchats/plugins/local/demo-plugin/skills", "from-plugin", "plugin skill");
        write_skill(root, ".redchats/plugins/cache/marketplace/nested/skills", "nested-plugin", "nested plugin skill");
        let report = discover(root);
        let names: Vec<&str> = report.skills.iter().map(|s| s.name.as_str()).collect();
        assert!(names.contains(&"from-plugin"), "{names:?}");
        assert!(names.contains(&"nested-plugin"), "{names:?}");
    }
}
