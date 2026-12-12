//! Bounded project guidance and explicitly attached editor selections.

use std::{io::Read, path::{Path, PathBuf}};

use serde::{Deserialize, Serialize};

use super::super::home_layout::component_dirs;
use super::super::skill_catalog::{TurnSkill, turn_commands, turn_skills};

const TOTAL_BUDGET: usize = 12_288;
const FILE_BUDGET: usize = 3_072;
const MAX_REFERENCES: usize = 4;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileReference {
    file: String,
    start_line: usize,
    end_line: usize,
}

#[derive(Serialize)]
struct Source {
    path: String,
    text: String,
    truncated: bool,
}

#[derive(Serialize)]
pub(crate) struct ProjectContext {
    directory: String,
    instructions: Vec<Source>,
    files: Vec<Source>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    skills: Vec<TurnSkill>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    agents: Vec<super::super::agent_profiles::AgentProfile>,
}

impl ProjectContext {
    pub(super) fn requested_task(&self, prompt: &str, mode: redchats_agent_core::session::TurnMode) -> Option<redchats_agent_core::client::ToolCallReq> {
        if !mode.permits_mutations() { return None; }
        let prompt = prompt.trim();
        let token = prompt.split_whitespace().next()?;
        let name = token.strip_prefix('/')?;
        if !self.agents.iter().any(|agent| agent.name == name) { return None; }
        let request = prompt[token.len()..].trim();
        let instruction = if request.is_empty() { "Explain what you can help with in this workspace." } else { request };
        let mut args = serde_json::json!({ "agent": name, "prompt": instruction });
        if mode == redchats_agent_core::session::TurnMode::Multitask {
            args["mode"] = serde_json::json!("implement");
        }
        Some(redchats_agent_core::client::ToolCallReq {
            name: "task".into(), id: None, args_json: args.to_string(),
        })
    }

    pub(crate) fn input_bytes(&self) -> usize {
        self.directory.len() + self.instructions.iter().chain(&self.files)
            .map(|source| source.path.len() + source.text.len())
            .sum::<usize>()
            + self.agents.iter().map(|agent| agent.name.len() + agent.description.len()).sum::<usize>()
            + self.skills.iter().map(|skill| skill.name.len() + skill.description.len()
                + skill.path.as_ref().map_or(0, String::len) + skill.instructions.as_ref().map_or(0, String::len)).sum::<usize>()
    }
}

fn prefix(text: &str, budget: usize) -> &str {
    let mut end = budget.min(text.len());
    while !text.is_char_boundary(end) { end -= 1; }
    &text[..end]
}

fn relative_wire(path: &Path) -> Option<String> {
    let parts = path.iter().map(|part| part.to_str()).collect::<Option<Vec<_>>>()?;
    let text = parts.join("/");
    if text.len() > 1024 || text.contains(':') || text.chars().any(char::is_control) {
        return None;
    }
    Some(text)
}

fn instructions_at(root: &Path, folder: &Path, budget: usize) -> Option<Source> {
    if budget == 0 { return None; }
    for name in ["AGENTS.override.md", "AGENTS.md"] {
        let relative = folder.join(name);
        let Ok(target) = redchats_code_core::resolve(root, &relative) else { continue };
        let Ok(metadata) = std::fs::symlink_metadata(target.path()) else { continue };
        if !metadata.is_file() { continue; }
        let Ok(file) = std::fs::File::open(target.path()) else { continue };
        let mut bytes = Vec::new();
        if file.take((budget + 4) as u64).read_to_end(&mut bytes).is_err() || bytes.contains(&0) {
            continue;
        }
        let text = String::from_utf8_lossy(&bytes);
        return Some(Source {
            path: relative_wire(&relative)?,
            text: prefix(&text, budget).to_owned(),
            truncated: metadata.len() > budget as u64 || text.len() > budget,
        });
    }
    None
}

/// Folder rules (`.redchats/rules` + `.cursor/rules` + plugin rule
/// folders, project then home) as extra instruction sources,
/// sharing the caller's remaining budget. First file per stem wins.
fn rules_sources(root: &Path, home: Option<&Path>, remaining: &mut usize) -> Vec<Source> {
    let mut out: Vec<Source> = Vec::new();
    let mut seen_stems: Vec<String> = Vec::new();
    let mut bases: Vec<(&Path, bool)> = vec![(root, true)];
    if let Some(home) = home {
        bases.push((home, false));
    }
    'outer: for (base, is_project) in bases {
        for dir in component_dirs(base, "rules") {
            let Ok(entries) = std::fs::read_dir(&dir) else { continue };
            let mut paths: Vec<PathBuf> = entries.flatten().map(|e| e.path()).filter(|p| {
                matches!(p.extension().and_then(|v| v.to_str()), Some("md" | "mdc"))
                    && std::fs::symlink_metadata(p).is_ok_and(|m| m.is_file() && !m.file_type().is_symlink() && m.len() <= 256 * 1024)
            }).collect();
            paths.sort();
            for path in paths {
                if *remaining == 0 || out.len() >= 8 { break 'outer; }
                let Some(stem) = path.file_stem().map(|s| s.to_string_lossy().into_owned()) else { continue };
                if seen_stems.contains(&stem) { continue; }
                seen_stems.push(stem);
                let Ok(metadata) = std::fs::symlink_metadata(&path) else { continue };
                let Ok(file) = std::fs::File::open(&path) else { continue };
                let mut bytes = Vec::new();
                if file.take((*remaining + 4) as u64).read_to_end(&mut bytes).is_err() || bytes.contains(&0) {
                    continue;
                }
                let text = String::from_utf8_lossy(&bytes);
                let kept = prefix(&text, (*remaining).min(4_096)).to_owned();
                *remaining -= kept.len();
                let wire = if is_project {
                    relative_wire(path.strip_prefix(root).unwrap_or(&path))
                } else {
                    path.strip_prefix(base).ok()
                        .and_then(relative_wire)
                        .map(|rel| format!("~/{rel}"))
                };
                if let Some(path) = wire {
                    out.push(Source {
                        truncated: metadata.len() > kept.len() as u64,
                        path,
                        text: kept,
                    });
                }
            }
        }
    }
    out
}

pub(crate) fn collect(root: Option<&Path>, home: Option<&Path>, references: &[FileReference], prompt: &str) -> Option<ProjectContext> {
    let agents = super::super::agent_profiles::discover(root, home);
    let token = prompt.split_whitespace().next().and_then(|value| value.strip_prefix('/'));
    let effective_prompt = if agents.iter().any(|agent| Some(agent.name.as_str()) == token) { "" } else { prompt };
    let mut skills = turn_skills(root, home, effective_prompt);
    // Folder commands (`/<name>` in .redchats/commands etc.) ride
    // the same selected-instructions channel as skills.
    for command in turn_commands(root, home, effective_prompt) {
        if !skills.iter().any(|skill| skill.name == command.name) {
            skills.push(command);
        }
    }
    let Some(root) = root else {
        return (!skills.is_empty() || !agents.is_empty()).then_some(ProjectContext {
            directory: String::new(), instructions: Vec::new(), files: Vec::new(), skills, agents,
        });
    };
    let mut files: Vec<Source> = Vec::new();
    for reference in references.iter().take(MAX_REFERENCES) {
        let relative = PathBuf::from(&reference.file);
        let Some(path) = relative_wire(&relative) else { continue };
        if reference.start_line == 0 || reference.end_line < reference.start_line {
            continue;
        }
        let Ok(target) = redchats_code_core::resolve(root, &relative) else { continue };
        let Ok(Some(content)) = redchats_code_core::snapshot(&target) else { continue };
        if content.contains('\0') { continue; }
        let mut selected = content.lines().skip(reference.start_line - 1).take(200).peekable();
        if selected.peek().is_none() { continue; }
        let existing = files.iter_mut().find(|source| source.path == path);
        let used = existing.as_ref().map_or(0, |source| source.text.len());
        let limit = FILE_BUDGET.saturating_sub(used);
        let mut text = format!("Selected lines starting at {}:\n", reference.start_line);
        if text.len() >= limit {
            if let Some(source) = existing { source.truncated = true; }
            continue;
        }
        let mut truncated = false;
        for _ in reference.start_line..=reference.end_line.min(reference.start_line.saturating_add(199)) {
            let Some(line) = selected.next() else { break };
            if text.len() == limit {
                truncated = true;
                break;
            }
            let available = limit.saturating_sub(text.len() + 1);
            if line.len() > available {
                text.push_str(prefix(line, available));
                truncated = true;
                break;
            }
            text.push_str(line);
            text.push('\n');
        }
        truncated |= reference.end_line.saturating_sub(reference.start_line) >= 200;
        if let Some(source) = existing {
            source.text.push_str(&text);
            source.truncated |= truncated;
        } else {
            files.push(Source { path, text, truncated });
        }
    }

    let mut directories = vec![PathBuf::new()];
    for file in &files {
        let mut parents: Vec<_> = Path::new(&file.path).ancestors().skip(1)
            .filter(|parent| !parent.as_os_str().is_empty()).collect();
        parents.reverse();
        for parent in parents {
            if !directories.iter().any(|dir| dir.as_path() == parent) {
                directories.push(parent.to_path_buf());
            }
        }
    }

    let mut instructions = Vec::new();
    let mut remaining = TOTAL_BUDGET;
    for dir in directories {
        if let Some(source) = instructions_at(root, &dir, remaining.min(4_096)) {
            remaining -= source.text.len();
            instructions.push(source);
        }
        if remaining == 0 || instructions.len() == 8 { break; }
    }
    if remaining > 0 && instructions.len() < 16 {
        instructions.extend(rules_sources(root, home, &mut remaining));
    }
    (!files.is_empty() || !instructions.is_empty() || !skills.is_empty() || !agents.is_empty()).then_some(ProjectContext {
        directory: String::new(), instructions, files, skills, agents,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp(tag: &str) -> PathBuf {
        static COUNTER: AtomicU64 = AtomicU64::new(0);
        let n = COUNTER.fetch_add(1, Ordering::Relaxed);
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos()).unwrap_or(0);
        let path = std::env::temp_dir().join(format!("redchats-rules-{tag}-{}-{nanos}-{n}", std::process::id()));
        std::fs::create_dir_all(path.join(".redchats/rules")).expect("rules dir");
        std::fs::create_dir_all(path.join(".redchats/commands")).expect("commands dir");
        path
    }

    #[test]
    fn folder_rules_join_instructions_within_budget() {
        let root = temp("collect");
        std::fs::write(root.join(".redchats/rules/style.md"), "Use short functions.\n").unwrap();
        std::fs::write(root.join(".cursor/rules"), "not a dir").unwrap_or(());
        let context = collect(Some(&root), None, &[], "hello").expect("context");
        assert!(context.instructions.iter().any(|s| s.path.ends_with("rules/style.md") && s.text.contains("short functions")), "{:?}", context.instructions.iter().map(|s| &s.path).collect::<Vec<_>>());
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn folder_command_selected_by_slash_token() {
        let root = temp("command");
        std::fs::write(root.join(".redchats/commands/ship.md"), "Ship flow body.\n").unwrap();
        let context = collect(Some(&root), None, &[], "/ship it").expect("context");
        assert!(context.skills.iter().any(|s| s.name == "ship" && s.instructions.as_deref().is_some_and(|t| t.contains("Ship flow"))));
        assert!(context.input_bytes() > 0);
        std::fs::remove_dir_all(&root).ok();
    }
}
