//! Redchats home layout (P0): the `~/.redchats/` user tree plus the
//! project-local `<root>/.redchats/` tree, mirroring Cursor's
//! `~/.cursor/` + `.cursor/` folders so every Customize feature has
//! one real home folder instead of fixture rows:
//!
//! ```text
//! ~/.redchats/            <root>/.redchats/
//!   skills/                 skills/      (also read: .agents/skills, .cursor/skills)
//!   agents/                 agents/      (also read: .cursor/agents)
//!   commands/               commands/    (also read: .cursor/commands)
//!   rules/                  rules/       (also read: .cursor/rules)
//!   plans/                  plans/
//!   plugins/{local,cache}/  plugins/
//!   projects/<slug>/        canvases/    (project canvas library, git-visible)
//!     canvases/             hooks.json   (also read: .cursor/hooks.json)
//!     mcps/                 mcp.json     (also read: .cursor/mcp.json)
//!   hooks.json / mcp.json
//! ```
//!
//! Discovery here is read-only listing for Customize; scaffolded
//! directories are created only by `agent_home_init`. Execution of
//! hooks/MCP/subagents from these folders is later waves (P2/P3);
//! skills and agents already execute via `redchats-skills` /
//! `agent_profiles::discover`, which read the same folders.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::Manager;

/// Subdirectories scaffolded under `~/.redchats/`.
pub const USER_DIRS: &[&str] = &[
    "skills", "agents", "commands", "rules", "plans", "plugins/local", "plugins/cache", "projects",
];
/// Subdirectories scaffolded under `<root>/.redchats/`.
pub const PROJECT_DIRS: &[&str] = &["skills", "agents", "commands", "rules", "plans", "plugins", "canvases"];

const MAX_ITEM_BYTES: u64 = 256 * 1024;
const MAX_BODY_CHARS: usize = 4_000;
const MAX_HOME_CANVAS_BYTES: u64 = 256 * 1024;

/// Cursor-style project slug: absolute path components joined with
/// `-`, any run of non `[A-Za-z0-9_-]` collapsed to one `-`.
/// `/home/u/proj` -> `home-u-proj`.
pub fn project_slug(root: &Path) -> String {
    let mut slug = String::new();
    for part in root.components() {
        let text = part.as_os_str().to_string_lossy();
        for ch in text.chars() {
            if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' {
                slug.push(ch);
            } else if !slug.is_empty() && !slug.ends_with('-') {
                slug.push('-');
            }
        }
        if !slug.ends_with('-') && !slug.is_empty() {
            slug.push('-');
        }
    }
    slug.trim_matches('-').to_owned()
}

/// `~/.redchats/projects/<slug>/canvases` for `root`.
pub fn home_canvas_dir(home: &Path, root: &Path) -> PathBuf {
    home.join(".redchats")
        .join("projects")
        .join(project_slug(root))
        .join("canvases")
}

fn ensure_dir(path: &Path, created: &mut Vec<String>, display: &str) -> Result<(), String> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.file_type().is_symlink() => {
            return Err(format!("refusing symlinked Redchats folder: {display}"));
        }
        Ok(meta) if meta.is_dir() => return Ok(()),
        Ok(_) => return Err(format!("Redchats folder path is not a directory: {display}")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(format!("cannot inspect {display}: {e}")),
    }
    fs::create_dir_all(path).map_err(|e| format!("cannot create {display}: {e}"))?;
    created.push(display.to_owned());
    Ok(())
}

/// Create `.redchats/` + `dirs` under `base` (idempotent). Returns
/// the relative paths actually created.
pub fn ensure_layout(base: &Path, dirs: &[&str]) -> Result<Vec<String>, String> {
    let root = base.join(".redchats");
    let mut created = Vec::new();
    ensure_dir(&root, &mut created, ".redchats")?;
    for dir in dirs {
        ensure_dir(&root.join(dir), &mut created, &format!(".redchats/{dir}"))?;
    }
    Ok(created)
}

/// Read one home-library canvas, fenced to its project's
/// `canvases/` directory (regular file, no symlinks, size-capped).
pub fn read_home_canvas(home: &Path, root: &Path, rel: &str) -> Result<String, String> {
    let dir = home_canvas_dir(home, root);
    let dir = dir.canonicalize().map_err(|e| format!("home canvases directory unavailable: {e}"))?;
    let target = dir.join(rel);
    let meta = fs::symlink_metadata(&target).map_err(|e| format!("canvas not found: {e}"))?;
    if meta.file_type().is_symlink() || !meta.is_file() || meta.len() > MAX_HOME_CANVAS_BYTES {
        return Err("canvas must be a regular file of at most 256 KiB".to_owned());
    }
    let canonical = target.canonicalize().map_err(|e| format!("canvas not found: {e}"))?;
    if !canonical.starts_with(&dir) {
        return Err("canvas path escapes the home canvases directory".to_owned());
    }
    let name = canonical.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    if !(name.ends_with(".canvas.tsx") || name.ends_with(".canvas.json") || name.ends_with(".canvas.html")) {
        return Err("only .canvas.tsx, .canvas.json and .canvas.html files are canvases".to_owned());
    }
    fs::read_to_string(&canonical).map_err(|e| format!("cannot read canvas: {e}"))
}

// ---- Customize folder listings ----

/// One discovered Customize row (mirrors `CustomizeItem` in TS).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderItem {
    pub name: String,
    pub description: String,
    pub body: String,
    pub path: String,
    pub scope: String,
}

/// Folder listings feeding every Customize tab (additive DTO slice
/// on `code_project_context`; absent on older hosts -> empty UI).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomizeLists {
    pub agents: Vec<FolderItem>,
    pub commands: Vec<FolderItem>,
    pub rules: Vec<FolderItem>,
    pub hooks: Vec<FolderItem>,
    pub plugins: Vec<FolderItem>,
    pub plans: Vec<FolderItem>,
    pub mcp_names: Vec<String>,
}

fn truncate_chars(text: &str, max: usize) -> String {
    text.chars().take(max).collect()
}

fn describe(text: &str) -> String {
    for line in text.lines() {
        let line = line.trim();
        if let Some(value) = line.strip_prefix("description:") {
            let value = value.trim().trim_matches(['"', '\'', '`']);
            if !value.is_empty() {
                return truncate_chars(value, 200);
            }
        }
    }
    for line in text.lines() {
        let line = line.trim().trim_start_matches('#').trim();
        if !line.is_empty() && !line.starts_with("---") {
            return truncate_chars(line, 200);
        }
    }
    String::new()
}

/// Component folders for one feature under a base (home or
/// project root): `.redchats/<folder>`, `.cursor/<folder>`, then
/// plugin component folders (`plugins/{local,cache}/<plugin>/<folder>`
/// and one marketplace nesting level). Sorted, deduped, dirs only.
pub fn component_dirs(base: &Path, folder: &str) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = vec![
        base.join(".redchats").join(folder),
        base.join(".cursor").join(folder),
    ];
    for parent in [
        base.join(".redchats/plugins/local"),
        base.join(".redchats/plugins/cache"),
        base.join(".redchats/plugins"),
        base.join(".cursor/plugins/local"),
        base.join(".cursor/plugins/cache"),
    ] {
        let Ok(entries) = fs::read_dir(&parent) else { continue };
        let mut subs: Vec<PathBuf> = entries.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
        subs.sort();
        for sub in &subs {
            out.push(sub.join(folder));
            if let Ok(nested) = fs::read_dir(sub) {
                let mut deeper: Vec<PathBuf> = nested.flatten().map(|e| e.path().join(folder)).collect();
                deeper.sort();
                out.extend(deeper);
            }
        }
    }
    out.retain(|dir| dir.is_dir());
    let mut seen = std::collections::BTreeSet::new();
    out.retain(|dir| seen.insert(dir.clone()));
    out
}

fn scan_md(dir: &Path, scope: &str, out: &mut Vec<FolderItem>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    let mut paths: Vec<PathBuf> = entries.flatten().map(|e| e.path()).filter(|p| {
        matches!(p.extension().and_then(|v| v.to_str()), Some("md" | "mdc"))
            && fs::symlink_metadata(p).is_ok_and(|m| m.is_file() && !m.file_type().is_symlink() && m.len() <= MAX_ITEM_BYTES)
    }).collect();
    paths.sort();
    for path in paths {
        let Ok(text) = fs::read_to_string(&path) else { continue };
        let Some(stem) = path.file_stem().map(|s| s.to_string_lossy().into_owned()).filter(|s| !s.is_empty()) else { continue };
        if out.iter().any(|i| i.scope == scope && i.name == stem) { continue; }
        out.push(FolderItem {
            description: describe(&text),
            body: truncate_chars(&text, MAX_BODY_CHARS),
            path: path.to_string_lossy().into_owned(),
            name: stem,
            scope: scope.to_owned(),
        });
    }
}

fn scan_plugins(dir: &Path, scope: &str, out: &mut Vec<FolderItem>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    let mut dirs: Vec<PathBuf> = entries.flatten().map(|e| e.path()).filter(|p| {
        fs::symlink_metadata(p).is_ok_and(|m| m.is_dir() && !m.file_type().is_symlink())
    }).collect();
    dirs.sort();
    for path in dirs {
        let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        if name.is_empty() || out.iter().any(|i| i.scope == scope && i.name == name) { continue; }
        let description = fs::read_to_string(path.join("plugin.json")).ok()
            .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
            .and_then(|value| value.get("description").and_then(|v| v.as_str()).map(str::to_owned))
            .unwrap_or_default();
        out.push(FolderItem {
            body: if description.is_empty() { name.clone() } else { description.clone() },
            path: path.to_string_lossy().into_owned(),
            name,
            scope: scope.to_owned(),
            description,
        });
    }
}

fn scan_hooks(path: &Path, scope: &str, out: &mut Vec<FolderItem>) {
    let Ok(text) = fs::read_to_string(path) else { return };
    let Ok(value) = serde_json::from_str::<serde_json::Value>(&text) else { return };
    let Some(hooks) = value.get("hooks").and_then(|v| v.as_object()) else { return };
    let mut events: Vec<&String> = hooks.keys().collect();
    events.sort();
    for event in events {
        let Some(commands) = hooks[event].as_array() else { continue };
        for entry in commands {
            let Some(command) = entry.get("command").and_then(|v| v.as_str()) else { continue };
            out.push(FolderItem {
                name: event.clone(),
                description: truncate_chars(command, 200),
                body: format!("Runs on the {event} lifecycle event: {command}"),
                path: path.to_string_lossy().into_owned(),
                scope: scope.to_owned(),
            });
        }
    }
}

fn mcp_names(paths: &[PathBuf]) -> Vec<String> {
    let mut seen = BTreeSet::new();
    let mut names = Vec::new();
    for path in paths {
        let Ok(text) = fs::read_to_string(path) else { continue };
        let Ok(config) = redchats_mcp::McpConfig::from_json_str(&text) else { continue };
        for server in config.servers {
            if seen.insert(server.name.clone()) {
                names.push(server.name);
            }
        }
    }
    names
}

/// Real folder listings for Customize (no fixtures). Missing
/// folders simply contribute no rows.
pub fn customize_lists(root: &Path, home: Option<&Path>) -> CustomizeLists {
    let mut lists = CustomizeLists::default();
    let folders: [(&str, &str, &mut Vec<FolderItem>); 4] = [
        ("agents", "agents", &mut lists.agents),
        ("commands", "commands", &mut lists.commands),
        ("rules", "rules", &mut lists.rules),
        ("plans", "plans", &mut lists.plans),
    ];
    for (relative, _label, out) in folders {
        scan_md(&root.join(".redchats").join(relative), "project", out);
        scan_md(&root.join(".cursor").join(relative), "project", out);
        if let Some(home) = home {
            scan_md(&home.join(".redchats").join(relative), "user", out);
            if relative == "agents" || relative == "rules" || relative == "commands" {
                scan_md(&home.join(".cursor").join(relative), "user", out);
            }
        }
    }
    scan_plugins(&root.join(".redchats/plugins"), "project", &mut lists.plugins);
    if let Some(home) = home {
        scan_plugins(&home.join(".redchats/plugins/local"), "user", &mut lists.plugins);
        scan_plugins(&home.join(".redchats/plugins/cache"), "user", &mut lists.plugins);
        for rel in [".redchats/hooks.json", ".cursor/hooks.json"] {
            scan_hooks(&home.join(rel), "user", &mut lists.hooks);
        }
    }
    for rel in [".redchats/hooks.json", ".cursor/hooks.json"] {
        scan_hooks(&root.join(rel), "project", &mut lists.hooks);
    }
    let mut mcp_paths = vec![root.join(".redchats/mcp.json"), root.join(".cursor/mcp.json")];
    if let Some(home) = home {
        mcp_paths.push(home.join(".redchats/mcp.json"));
        mcp_paths.push(home.join(".cursor/mcp.json"));
    }
    lists.mcp_names = mcp_names(&mcp_paths);
    lists
}

// ---- Tauri commands ----

/// Result of `agent_home_init` (folder scaffold report).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeLayoutInfo {
    pub home: String,
    pub home_created: Vec<String>,
    pub project: String,
    pub project_created: Vec<String>,
    pub canvas_dir: String,
}

#[tauri::command]
pub fn agent_home_init(app: tauri::AppHandle, root: String) -> Result<HomeLayoutInfo, String> {
    let root = super::host::validate_root_dir(Path::new(&root))?;
    let home = app.path().home_dir().map_err(|e| format!("home directory unavailable: {e}"))?;
    let home_created = ensure_layout(&home, USER_DIRS)?;
    let project_created = ensure_layout(&root, PROJECT_DIRS)?;
    Ok(HomeLayoutInfo {
        canvas_dir: home_canvas_dir(&home, &root).to_string_lossy().into_owned(),
        project: root.join(".redchats").to_string_lossy().into_owned(),
        home: home.join(".redchats").to_string_lossy().into_owned(),
        home_created,
        project_created,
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
        let path = std::env::temp_dir().join(format!("redchats-home-{tag}-{}-{nanos}-{n}", std::process::id()));
        fs::create_dir_all(&path).expect("temp dir");
        path
    }

    #[test]
    fn slug_matches_cursor_shape() {
        assert_eq!(project_slug(Path::new("/home/vincent/projects/chatbot/desktop-tauri")), "home-vincent-projects-chatbot-desktop-tauri");
        assert_eq!(project_slug(Path::new("/tmp/a.b/c_d")), "tmp-a-b-c_d");
        assert_eq!(project_slug(Path::new("/")), "");
    }

    #[test]
    fn ensure_layout_creates_once_and_is_idempotent() {
        let base = temp("layout");
        let created = ensure_layout(&base, PROJECT_DIRS).expect("layout");
        assert!(created.contains(&".redchats".to_owned()));
        assert!(base.join(".redchats/canvases").is_dir());
        assert!(ensure_layout(&base, PROJECT_DIRS).expect("again").is_empty());
        fs::remove_dir_all(&base).ok();
    }

    #[test]
    fn customize_lists_read_real_folders() {
        let root = temp("customize");
        let home = temp("customize-home");
        fs::create_dir_all(root.join(".redchats/agents")).unwrap();
        fs::write(root.join(".redchats/agents/helper.md"), "---\ndescription: Helps review\n---\nBody text\n").unwrap();
        fs::create_dir_all(root.join(".redchats/commands")).unwrap();
        fs::write(root.join(".redchats/commands/ship.md"), "# Ship it\nDo the ship flow.\n").unwrap();
        fs::write(root.join(".redchats/hooks.json"), r#"{"version":1,"hooks":{"preToolUse":[{"command":"echo hi"}]}}"#).unwrap();
        fs::write(root.join(".redchats/mcp.json"), r#"{"mcpServers":{"figma":{"command":"npx","args":["-y","figma-mcp"]}}}"#).unwrap();
        let lists = customize_lists(&root, Some(&home));
        assert_eq!(lists.agents.len(), 1);
        assert_eq!(lists.agents[0].name, "helper");
        assert_eq!(lists.agents[0].description, "Helps review");
        assert_eq!(lists.agents[0].scope, "project");
        assert_eq!(lists.commands[0].name, "ship");
        assert_eq!(lists.hooks[0].name, "preToolUse");
        assert_eq!(lists.mcp_names, ["figma"]);
        fs::remove_dir_all(&root).ok();
        fs::remove_dir_all(&home).ok();
    }

    #[test]
    fn home_canvas_read_is_fenced() {
        let home = temp("canvas-home");
        let root = Path::new("/home/vincent/projects/demo");
        let dir = home_canvas_dir(&home, root);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("board.canvas.tsx"), "export default () => null;").unwrap();
        assert!(read_home_canvas(&home, root, "board.canvas.tsx").is_ok());
        assert!(read_home_canvas(&home, root, "../escape.canvas.tsx").is_err());
        assert!(read_home_canvas(&home, root, "missing.canvas.tsx").is_err());
        fs::remove_dir_all(&home).ok();
    }
}
