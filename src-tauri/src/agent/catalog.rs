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
    pub retired_skills: Vec<RetiredSkill>,
    pub mcp_servers: Vec<McpServerDescriptor>,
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

fn skill_summaries(root: &Path, notices: &mut Vec<String>) -> Vec<SkillSummary> {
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
            // Skills crate scans only project roots, so scope is project.
            let model_invocable = !skill.model_invocation_disabled;
            SkillSummary {
                name: skill.name.clone(),
                description: skill.description.clone(),
                path: skill.path.to_string_lossy().into_owned(),
                scope: "project".to_owned(),
                policy: SkillPolicy {
                    allow_implicit_invocation: model_invocable,
                    model_invocable,
                    user_invocable: true,
                },
            }
        })
        .collect()
}

fn mcp_descriptors(root: &Path, notices: &mut Vec<String>) -> Vec<McpServerDescriptor> {
    let config_path = root.join(".cursor").join("mcp.json");
    let text = match fs::read_to_string(&config_path) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Vec::new(),
        Err(e) => {
            notices.push(format!(
                "mcp config unreadable {}: {e}",
                config_path.display()
            ));
            return Vec::new();
        }
    };
    match redchats_mcp::McpConfig::from_json_str(&text) {
        Ok(config) => config
            .servers
            .iter()
            .map(|server| McpServerDescriptor {
                id: server.name.clone(),
                name: server.name.clone(),
                generation: None,
                tools: Vec::new(),
            })
            .collect(),
        Err(e) => {
            notices.push(format!("mcp config refused {}: {e}", config_path.display()));
            Vec::new()
        }
    }
}

/// `code_project_context` core (pure over `root` + its ancestors).
pub fn project_context_inner(root: &Path) -> Result<ExtendedProjectContext, String> {
    let root = validate_root_dir(root)?;
    let mut notices: Vec<String> = Vec::new();
    let sources = instruction_sources(&root, &mut notices);
    let skills = skill_summaries(&root, &mut notices);
    let mcp_servers = mcp_descriptors(&root, &mut notices);
    Ok(ExtendedProjectContext {
        sources,
        notices,
        skills,
        // Retirement needs a previous snapshot; absent here.
        retired_skills: Vec::new(),
        mcp_servers,
    })
}

/// `code_execution_capabilities` core: real detect facts only.
pub fn capabilities_inner() -> ExecutionCapabilities {
    let backend = redchats_sandboxing::detect_backend();
    let platform = std::env::consts::OS.to_owned();
    let (enforcement, backend_name) = if backend.available {
        ("partial", "bwrap")
    } else {
        ("unavailable", "none")
    };
    ExecutionCapabilities {
        enforcement: enforcement.to_owned(),
        backend: backend_name.to_owned(),
        reason: format!("{} (platform {platform})", backend.reason),
        check_programs: Vec::new(),
        writable_checks: false,
        tools: redchats_tools::builtin_specs()
            .iter()
            .map(|spec| spec.name.clone())
            .collect(),
        platform,
        mcp_servers: None,
    }
}

// --- Tauri commands (thin wrappers over the *_inner helpers) ---

#[tauri::command]
pub fn code_project_context(root: String) -> Result<ExtendedProjectContext, String> {
    project_context_inner(Path::new(&root))
}

#[tauri::command]
pub fn code_execution_capabilities() -> Result<ExecutionCapabilities, String> {
    Ok(capabilities_inner())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp(tag: &str) -> PathBuf {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-agent-catalog-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("mkdir temp root");
        dir
    }

    #[test]
    fn context_frames_instructions_and_maps_skills_and_mcp_names() {
        let root = temp("ctx");
        fs::write(root.join("AGENTS.md"), "plain\n").expect("write agents");
        fs::write(root.join("AGENTS.override.md"), "be nice\n").expect("write override");
        let skill_dir = root.join(".cursor/skills/demo");
        fs::create_dir_all(&skill_dir).expect("mkdir skill");
        fs::write(
            skill_dir.join("SKILL.md"),
            "---\nname: demo\ndescription: demo skill\n---\nbody\n",
        )
        .expect("write skill");
        fs::write(
            root.join(".cursor/mcp.json"),
            r#"{"mcpServers":{"local":{"command":"npx","args":["-y","pkg"],"env":{"API_KEY":"secret-value"}}}}"#,
        )
        .expect("write mcp config");
        let ctx = project_context_inner(&root).expect("context");
        assert_eq!(ctx.sources.len(), 1);
        assert!(
            ctx.sources[0].text.contains("be nice"),
            "override wins per directory"
        );
        assert!(
            !ctx.sources[0].text.contains("plain"),
            "plain loses to override"
        );
        assert!(
            ctx.sources[0]
                .text
                .contains("subordinate to system instructions")
        );
        assert!(!ctx.sources[0].truncated);
        assert_eq!(ctx.skills.len(), 1);
        assert_eq!(ctx.skills[0].name, "demo");
        assert_eq!(ctx.skills[0].scope, "project");
        assert!(ctx.skills[0].policy.model_invocable);
        assert_eq!(ctx.mcp_servers.len(), 1);
        assert_eq!(ctx.mcp_servers[0].name, "local");
        assert_eq!(ctx.mcp_servers[0].generation, None);
        let json = serde_json::to_string(&ctx).expect("serialize");
        assert!(
            !json.contains("secret-value"),
            "env secrets never cross: {json}"
        );
        assert!(!json.contains("npx"), "commands never cross: {json}");
        assert!(ctx.retired_skills.is_empty());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn malformed_mcp_config_becomes_notice_not_error() {
        let root = temp("badmcp");
        fs::create_dir_all(root.join(".cursor")).expect("mkdir cursor");
        fs::write(root.join(".cursor/mcp.json"), "{not json").expect("write bad config");
        let ctx = project_context_inner(&root).expect("context still ok");
        assert!(ctx.mcp_servers.is_empty());
        assert!(
            ctx.notices.iter().any(|n| n.contains("mcp config refused")),
            "{:?}",
            ctx.notices
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn capabilities_match_detect_backend_and_builtin_tools() {
        let caps = capabilities_inner();
        let backend = redchats_sandboxing::detect_backend();
        assert_eq!(caps.platform, std::env::consts::OS);
        if backend.available {
            assert_eq!(caps.backend, "bwrap");
            assert_eq!(caps.enforcement, "partial");
        } else {
            assert_eq!(caps.backend, "none");
            assert_eq!(caps.enforcement, "unavailable");
        }
        let expected: Vec<String> = redchats_tools::builtin_specs()
            .iter()
            .map(|s| s.name.clone())
            .collect();
        assert_eq!(caps.tools, expected);
        assert!(!caps.writable_checks && caps.check_programs.is_empty());
        assert!(caps.reason.contains(std::env::consts::OS));
    }
}
