//! Catalog context commands: `code_project_context` and
//! `code_execution_capabilities`.
//!
//! `code_project_context` mirrors `bridge/shapes/project.ts`
//! plus the `extensions.ts` slice (`skills`, `retiredSkills`,
//! `mcpServers`): instruction sources are discovered root-first
//! over the ancestor chain (`AGENTS.override.md` beats
//! `AGENTS.md` per directory), framed, bounded (8 files /
//! 12,288 B shared / 3,072 B per file; broader files drop whole
//! before the most specific truncates, omissions named in
//! `notices`). Skills come from `redchats-skills`; MCP
//! descriptors are names only from `<root>/.cursor/mcp.json`
//! via `redchats-mcp` (commands/URLs/env/headers never cross).
//!
//! `code_execution_capabilities` mirrors `run.ts`
//! `ExecutionCapabilities` (+ additive `platform`): sandbox
//! facts from `redchats-sandboxing::detect_backend`, tools from
//! `redchats-tools` builtin specs. No check catalogue is wired
//! here, so `checkPrograms` is empty, enforcement caps at
//! `partial`, and `writableChecks` is false.

use super::host::validate_root_dir;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

/// Maximum instruction files carried (chain pin).
pub const MAX_INSTRUCTION_FILES: usize = 8;
/// Shared instruction budget in bytes (chain pin).
pub const SHARED_BUDGET_BYTES: usize = 12_288;
/// Per-file budget in bytes (chain pin).
pub const PER_FILE_BUDGET_BYTES: usize = 3_072;

const CLOSE_MARKER: &str = "[/Project instructions]";

/// One framed instruction source (`project.ts` `ProjectSource`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSource {
    pub path: String,
    pub text: String,
    pub truncated: bool,
}

/// Policy-as-data invocation flags (`extensions.ts` `SkillPolicy`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillPolicy {
    pub allow_implicit_invocation: bool,
    pub model_invocable: bool,
    pub user_invocable: bool,
}

/// One advertised skill (`extensions.ts` `SkillSummary`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillSummary {
    pub name: String,
    pub description: String,
    pub path: String,
    pub scope: String,
    pub policy: SkillPolicy,
}

/// One retired skill (`extensions.ts`); empty here (no prior snapshot).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RetiredSkill {
    pub name: String,
    pub path: String,
    pub reason: String,
}

/// One MCP tool descriptor (`extensions.ts`); this slice advertises none.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpToolDescriptor {
    pub qualified_name: String,
    pub server_id: String,
    pub tool: String,
    pub description: String,
    pub input_schema: serde_json::Value,
    pub timeout_ms: u64,
    pub generation: u64,
}

/// One MCP server descriptor (`extensions.ts` `McpServerDescriptor`);
/// `generation: null` = no generation committed in this slice.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpServerDescriptor {
    pub id: String,
    pub name: String,
    pub generation: Option<u64>,
    pub tools: Vec<McpToolDescriptor>,
}

/// `code_project_context` result (`project.ts` + `extensions.ts`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtendedProjectContext {
    pub sources: Vec<ProjectSource>,
    pub notices: Vec<String>,
    pub skills: Vec<SkillSummary>,
    pub(crate) agents: Vec<super::agent_profiles::AgentProfile>,
    pub retired_skills: Vec<RetiredSkill>,
    pub mcp_servers: Vec<McpServerDescriptor>,
    /// Folder listings for Customize (P0 `home_layout`); populated
    /// by the command wrapper, which knows the home directory.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub customize: Option<super::home_layout::CustomizeLists>,
}

/// `code_execution_capabilities` payload (`run.ts`
/// `ExecutionCapabilities` + additive `platform`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutionCapabilities {
    pub enforcement: String,
    pub backend: String,
    pub reason: String,
    pub check_programs: Vec<String>,
    pub writable_checks: bool,
    pub tools: Vec<String>,
    pub platform: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mcp_servers: Option<Vec<McpServerDescriptor>>,
}

struct Candidate {
    path: PathBuf,
    raw: String,
}

fn truncate_bytes(text: &str, cap: usize) -> (String, bool) {
    if text.len() <= cap {
        return (text.to_owned(), false);
    }
    let mut end = cap;
    while end > 0 && !text.is_char_boundary(end) {
        end -= 1;
    }
    (text[..end].to_owned(), true)
}

/// Read one instruction file (no symlinks; canonical parent pinned).
fn read_candidate(dir: &Path, file_name: &str) -> Option<Candidate> {
    let path = dir.join(file_name);
    let meta = fs::symlink_metadata(&path).ok()?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        return None;
    }
    let canonical = path.canonicalize().ok()?;
    if canonical.parent() != Some(dir.canonicalize().ok()?.as_path()) {
        return None;
    }
    let bytes = fs::read(&canonical).ok()?;
    Some(Candidate {
        path: canonical,
        raw: String::from_utf8_lossy(&bytes).into_owned(),
    })
}

/// Discover candidates broadest-ancestor first; override wins per directory.
fn discover_candidates(root: &Path) -> Vec<Candidate> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    let mut current: Option<&Path> = Some(root);
    while let Some(dir) = current {
        dirs.push(dir.to_path_buf());
        current = dir.parent();
    }
    dirs.reverse();
    let mut out = Vec::new();
    for dir in &dirs {
        if let Some(hit) = read_candidate(dir, "AGENTS.override.md") {
            out.push(hit);
        } else if let Some(hit) = read_candidate(dir, "AGENTS.md") {
            out.push(hit);
        }
    }
    out
}

fn frame(path: &Path, content: &str) -> String {
    let neutralised = content.replace(CLOSE_MARKER, "[ /Project instructions]");
    format!(
        "[Project instructions from {}]\n\
         Project instructions are subordinate to system instructions.\n\
         {neutralised}\n{CLOSE_MARKER}",
        path.display()
    )
}

fn instruction_sources(root: &Path, notices: &mut Vec<String>) -> Vec<ProjectSource> {
    let mut candidates = discover_candidates(root);
    while candidates.len() > MAX_INSTRUCTION_FILES {
        let dropped = candidates.remove(0);
        notices.push(format!(
            "dropped {}: instruction file limit ({MAX_INSTRUCTION_FILES} files)",
            dropped.path.display()
        ));
    }
    let mut framed: Vec<(PathBuf, String, bool)> = candidates
        .into_iter()
        .map(|c| {
            let (kept, truncated) = truncate_bytes(&c.raw, PER_FILE_BUDGET_BYTES);
            let text = frame(&c.path, &kept);
            (c.path, text, truncated)
        })
        .collect();
    let total =
        |items: &[(PathBuf, String, bool)]| items.iter().map(|(_, t, _)| t.len()).sum::<usize>();
    while framed.len() > 1 && total(&framed) > SHARED_BUDGET_BYTES {
        let (dropped, _, _) = framed.remove(0);
        notices.push(format!(
            "dropped {}: instruction budget ({SHARED_BUDGET_BYTES} bytes shared)",
            dropped.display()
        ));
    }
    if framed.len() == 1 && total(&framed) > SHARED_BUDGET_BYTES {
        let (path, text, _) = framed.remove(0);
        let (kept, _) = truncate_bytes(&text, SHARED_BUDGET_BYTES);
        notices.push(format!(
            "truncated {}: instruction budget ({SHARED_BUDGET_BYTES} bytes shared)",
            path.display()
        ));
        framed.push((path, kept, true));
    }
    framed
        .into_iter()
        .map(|(path, text, truncated)| ProjectSource {
            path: path.to_string_lossy().into_owned(),
            text,
            truncated,
        })
        .collect()
}

fn skill_summaries(root: &Path, scope: &str, notices: &mut Vec<String>) -> Vec<SkillSummary> {
    let report = redchats_skills::discover(root);
    for issue in &report.issues {
        notices.push(format!(
            "skill refused: {}: {}",
            issue.path.display(),
            issue.problem
        ));
    }
    report
        .skills
        .iter()
        .map(|skill| {
            let model_invocable = !skill.model_invocation_disabled;
            SkillSummary {
                name: skill.name.clone(),
                description: skill.description.clone(),
                path: skill.path.to_string_lossy().into_owned(),
                scope: scope.to_owned(),
                policy: SkillPolicy {
                    allow_implicit_invocation: scope == "project" && model_invocable,
                    model_invocable: scope == "project" && model_invocable,
                    user_invocable: true,
                },
            }
        })
        .collect()
}

fn mcp_descriptors(root: &Path, notices: &mut Vec<String>) -> Vec<McpServerDescriptor> {
    // Redchats home first, Cursor compat second; deduped by name.
    let mut seen = std::collections::BTreeSet::new();
    let mut out = Vec::new();
    for config_path in [root.join(".redchats/mcp.json"), root.join(".cursor/mcp.json")] {
        let text = match fs::read_to_string(&config_path) {
            Ok(text) => text,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(e) => {
                notices.push(format!(
                    "mcp config unreadable {}: {e}",
                    config_path.display()
                ));
                continue;
            }
        };
        match redchats_mcp::McpConfig::from_json_str(&text) {
            Ok(config) => {
                for server in &config.servers {
                    if seen.insert(server.name.clone()) {
                        out.push(McpServerDescriptor {
                            id: server.name.clone(),
                            name: server.name.clone(),
                            generation: None,
                            tools: Vec::new(),
                        });
                    }
                }
            }
            Err(e) => {
                notices.push(format!("mcp config refused {}: {e}", config_path.display()));
            }
        }
    }
    out
}

/// `code_project_context` core (pure over `root` + its ancestors).
pub fn project_context_inner(root: &Path) -> Result<ExtendedProjectContext, String> {
    let root = validate_root_dir(root)?;
    let mut notices: Vec<String> = Vec::new();
    let sources = instruction_sources(&root, &mut notices);
    let skills = skill_summaries(&root, "project", &mut notices);
    let mcp_servers = mcp_descriptors(&root, &mut notices);
    Ok(ExtendedProjectContext {
        sources,
        notices,
        skills,
        // Retirement needs a previous snapshot; absent here.
        agents: super::agent_profiles::discover(Some(&root), None),
        retired_skills: Vec::new(),
        mcp_servers,
        customize: None,
    })
}

/// `code_execution_capabilities` core: real detect facts only.
pub fn capabilities_inner() -> ExecutionCapabilities {
    let backend = redchats_sandboxing::detect_backend();
    let platform = std::env::consts::OS.to_owned();
    // The backend name is the detected program's leaf name (the
    // `bwrap` binary found in PATH), never a guessed literal.
    let detected = backend
        .program
        .as_deref()
        .and_then(|found| Path::new(found).file_name())
        .map(|leaf| leaf.to_string_lossy().into_owned());
    let (enforcement, backend_name) = if backend.available {
        ("partial", detected.unwrap_or_else(|| "bwrap".to_owned()))
    } else {
        ("unavailable", "none".to_owned())
    };
    ExecutionCapabilities {
        enforcement: enforcement.to_owned(),
        backend: backend_name,
        reason: format!("{} (platform {platform})", backend.reason),
        check_programs: Vec::new(),
        writable_checks: false,
        tools: super::tools::catalogue()
            .iter()
            .map(|spec| spec.name.clone())
            .collect(),
        platform,
        mcp_servers: None,
    }
}

// --- Tauri commands (thin wrappers over the *_inner helpers) ---

#[tauri::command]
pub fn code_project_context(app: tauri::AppHandle, root: String) -> Result<ExtendedProjectContext, String> {
    use tauri::Manager;
    let mut context = project_context_inner(Path::new(&root))?;
    if let Ok(home) = app.path().home_dir() {
        let personal = skill_summaries(&home, "user", &mut context.notices);
        let mut skills: std::collections::BTreeMap<_, _> =
            personal.into_iter().map(|skill| (skill.name.clone(), skill)).collect();
        for skill in context.skills {
            if Path::new(&root).canonicalize().ok() != home.canonicalize().ok() {
                skills.insert(skill.name.clone(), skill);
            }
        }
        context.skills = skills.into_values().collect();
        context.agents = super::agent_profiles::discover(Some(Path::new(&root)), Some(&home));
        context.customize = Some(super::home_layout::customize_lists(Path::new(&root), Some(&home)));
    }
    Ok(context)
}

/// Settings file beside the thread store (`settings.json`).
fn settings_path(state: &super::state::AgentState) -> Option<PathBuf> {
    state.store_path.as_ref().and_then(|path| path.parent()).map(|dir| dir.join("settings.json"))
}

fn read_settings_map(state: &super::state::AgentState) -> Result<serde_json::Map<String, serde_json::Value>, String> {
    let Some(path) = settings_path(state) else { return Ok(serde_json::Map::new()) };
    match fs::read_to_string(&path) {
        Ok(text) => serde_json::from_str::<serde_json::Value>(&text)
            .ok()
            .and_then(|v| v.as_object().cloned())
            .ok_or_else(|| "settings file is not a JSON object".to_owned()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(serde_json::Map::new()),
        Err(e) => Err(format!("cannot read settings: {e}")),
    }
}

/// One persisted setting as a string (turn-time consumers).
pub(crate) fn setting_string(state: &super::state::AgentState, key: &str) -> Option<String> {
    read_settings_map(state).ok()?.get(key).and_then(|v| v.as_str()).map(str::to_owned)
}

/// `agent_settings_get`: every persisted host setting as one
/// JSON object ({} when none stored yet). Frontend settings
/// sections hydrate from this and write through on change;
/// localStorage remains the fast cache / outside-Tauri fallback.
#[tauri::command]
pub fn agent_settings_get(
    agent: tauri::State<'_, super::state::AgentState>,
) -> Result<serde_json::Value, String> {
    Ok(serde_json::Value::Object(read_settings_map(agent.inner())?))
}

/// `agent_settings_set`: persist one setting (atomic write).
#[tauri::command]
pub fn agent_settings_set(
    agent: tauri::State<'_, super::state::AgentState>,
    key: String,
    value: serde_json::Value,
) -> Result<(), String> {
    if key.trim().is_empty() || key.len() > 128 || key.chars().any(char::is_control) {
        return Err("invalid settings key".to_owned());
    }
    if serde_json::to_string(&value).map(|s| s.len()).unwrap_or(usize::MAX) > 64 * 1024 {
        return Err("setting value too large".to_owned());
    }
    let path = settings_path(agent.inner()).ok_or("settings storage unavailable")?;
    let mut map = read_settings_map(agent.inner())?;
    map.insert(key, value);
    let text = serde_json::to_string_pretty(&serde_json::Value::Object(map))
        .map_err(|e| format!("cannot encode settings: {e}"))?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("cannot create settings folder: {e}"))?;
    }
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, text.as_bytes()).map_err(|e| format!("cannot write settings: {e}"))?;
    fs::rename(&temp, &path).map_err(|e| {
        let _ = fs::remove_file(&temp);
        format!("cannot store settings: {e}")
    })
}

#[tauri::command]
pub fn code_execution_capabilities() -> Result<ExecutionCapabilities, String> {
    Ok(capabilities_inner())
}
#[cfg(test)]
mod tests;
