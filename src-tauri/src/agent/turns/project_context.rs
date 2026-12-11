//! Bounded project guidance and explicitly attached editor selections.

use std::{io::Read, path::{Path, PathBuf}};

use serde::{Deserialize, Serialize};

use super::super::skill_catalog::{TurnSkill, turn_skills};

const TOTAL_BUDGET: usize = 12_288;
const FILE_BUDGET: usize = 3_072;
const MAX_REFERENCES: usize = 4;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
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

pub(crate) fn collect(root: Option<&Path>, home: Option<&Path>, references: &[FileReference], prompt: &str) -> Option<ProjectContext> {
    let agents = super::super::agent_profiles::discover(root, home);
    let token = prompt.split_whitespace().next().and_then(|value| value.strip_prefix('/'));
    let skills = turn_skills(root, home, if agents.iter().any(|agent| Some(agent.name.as_str()) == token) { "" } else { prompt });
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
    (!files.is_empty() || !instructions.is_empty() || !skills.is_empty() || !agents.is_empty()).then_some(ProjectContext {
        directory: String::new(), instructions, files, skills, agents,
    })
}
