//! Plugin + marketplace host commands (Customize/Marketplace).
//!
//! Formats (Cursor docs + local `~/.cursor/plugins` evidence):
//! Agent Plugins carry a root `plugin.json`; Grok/Cursor plugins
//! carry `.cursor-plugin/plugin.json` (name required, components
//! discovered from skills/agents/commands/rules/hooks/mcp.json).
//! Marketplaces are git repos with `.cursor-plugin/marketplace.json`
//! (`{name, plugins:[{name, description, version, source}]}`).
//! Installed plugins live in `plugins/local/<name>` (user) or
//! `<root>/.redchats/plugins/<name>` (project); marketplace clones
//! live in `plugins/marketplaces/<name>`. Cursor folders under
//! `~/.cursor/plugins` are read for compatibility. Installing
//! copies a plugin folder (`.git` stripped, size-capped); component
//! execution reuses the existing folder scanners.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
#[allow(unused_imports)]
use tauri::Manager as _;

use super::host::validate_root_dir;
use super::repo_picker::valid_repo_name;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginComponents {
    pub skills: Vec<String>,
    pub agents: Vec<String>,
    pub commands: Vec<String>,
    pub rules: Vec<String>,
    pub hooks: bool,
    pub mcp: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginInfo {
    pub name: String,
    pub display_name: Option<String>,
    pub description: String,
    pub publisher: String,
    pub version: String,
    pub path: String,
    pub scope: String,
    pub origin: String,
    pub components: PluginComponents,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketplaceEntry {
    pub name: String,
    pub description: String,
    pub version: String,
    pub source: String,
    pub category: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketplaceInfo {
    pub name: String,
    pub path: String,
    pub scope: String,
    pub plugins: Vec<MarketplaceEntry>,
}

fn read_json_rel(dir: &Path, rels: &[&str]) -> Option<serde_json::Value> {
    rels.iter().find_map(|rel| {
        let text = fs::read_to_string(dir.join(rel)).ok()?;
        serde_json::from_str::<serde_json::Value>(&text).ok()
    })
}

fn manifest_value(dir: &Path) -> Option<serde_json::Value> {
    read_json_rel(dir, &["plugin.json", ".cursor-plugin/plugin.json", ".redchats-plugin/plugin.json"])
}

fn manifest_name(value: &serde_json::Value) -> Option<String> {
    value.get("name").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()).map(str::to_owned)
}

fn manifest_publisher(value: &serde_json::Value) -> String {
    if let Some(author) = value.get("author") {
        if let Some(name) = author.get("name").and_then(|v| v.as_str()) {
            return name.trim().to_owned();
        }
        if let Some(text) = author.as_str() {
            return text.trim().to_owned();
        }
    }
    value.get("publisher").and_then(|v| v.as_str()).unwrap_or("").trim().to_owned()
}

fn scan_components(dir: &Path) -> PluginComponents {
    let names_in = |folder: &str, exts: &[&str]| -> Vec<String> {
        let mut out = Vec::new();
        if let Ok(entries) = fs::read_dir(dir.join(folder)) {
            for entry in entries.flatten() {
                let path = entry.path();
                let is_dir = entry.file_type().is_ok_and(|t| t.is_dir());
                let stem = path.file_stem().map(|s| s.to_string_lossy().into_owned());
                let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("");
                let wanted = (is_dir && path.join("SKILL.md").is_file())
                    || (!is_dir && exts.contains(&ext));
                if wanted && let Some(stem) = stem {
                    out.push(stem);
                }
            }
        }
        out.sort();
        out
    };
    PluginComponents {
        skills: names_in("skills", &[]),
        agents: names_in("agents", &["md"]),
        commands: names_in("commands", &["md"]),
        rules: names_in("rules", &["md", "mdc"]),
        hooks: dir.join("hooks/hooks.json").is_file() || dir.join("hooks.json").is_file(),
        mcp: dir.join("mcp.json").is_file() || dir.join(".mcp.json").is_file(),
    }
}

fn plugin_info_for(dir: &Path, scope: &str, origin: &str) -> Option<PluginInfo> {
    let manifest = manifest_value(dir);
    let fallback = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let name = manifest.as_ref().and_then(manifest_name).unwrap_or(fallback);
    if name.is_empty() {
        return None;
    }
    let text = |key: &str| manifest.as_ref().and_then(|m| m.get(key)).and_then(|v| v.as_str()).unwrap_or("").trim().to_owned();
    Some(PluginInfo {
        display_name: {
            let display = text("displayName");
            (!display.is_empty()).then_some(display)
        },
        publisher: manifest.as_ref().map(manifest_publisher).unwrap_or_default(),
        components: scan_components(dir),
        description: text("description"),
        version: text("version"),
        path: dir.to_string_lossy().into_owned(),
        scope: scope.to_owned(),
        origin: origin.to_owned(),
        name,
    })
}

fn subdirs(dir: &Path) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = fs::read_dir(dir).map(|entries| {
        entries.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect()
    }).unwrap_or_default();
    out.sort();
    out
}

/// Plugin dirs under one plugins root: direct children with a
/// manifest (or any child for local roots), plus cache-style
/// `<marketplace>/<plugin>/<sha>` nestings.
fn scan_plugin_root(root: &Path, scope: &str, origin: &str, out: &mut Vec<PluginInfo>) {
    for child in subdirs(root) {
        if child.file_name().is_some_and(|n| n.to_string_lossy().starts_with('.')) {
            continue;
        }
        if (manifest_value(&child).is_some() || origin == "local")
            && let Some(info) = plugin_info_for(&child, scope, origin)
        {
            out.push(info);
            continue;
        }
        // Cache nesting: marketplace/plugin[/sha]
        for plugin_dir in subdirs(&child) {
            if manifest_value(&plugin_dir).is_some() {
                if let Some(info) = plugin_info_for(&plugin_dir, scope, "cache") {
                    out.push(info);
                }
                continue;
            }
            for sha_dir in subdirs(&plugin_dir) {
                if let Some(info) = plugin_info_for(&sha_dir, scope, "cache") {
                    out.push(info);
                }
            }
        }
    }
}

/// Installed plugins (user local/cache, compat Cursor folders,
/// project local), deduped by name in priority order.
pub fn plugin_list_inner(root: &Path, home: Option<&Path>) -> Vec<PluginInfo> {
    let mut out: Vec<PluginInfo> = Vec::new();
    let mut seen: BTreeSet<String> = BTreeSet::new();
    let mut push_new = |info: PluginInfo, out: &mut Vec<PluginInfo>| {
        if seen.insert(info.name.clone()) {
            out.push(info);
        }
    };
    if let Some(home) = home {
        let red = home.join(".redchats/plugins");
        let mut found = Vec::new();
        scan_plugin_root(&red.join("local"), "user", "local", &mut found);
        for info in found { push_new(info, &mut out); }
        let mut found = Vec::new();
        scan_plugin_root(&home.join(".cursor/plugins/local"), "user", "compat", &mut found);
        for info in found { push_new(info, &mut out); }
        let mut found = Vec::new();
        scan_plugin_root(&red.join("cache"), "user", "cache", &mut found);
        for info in found { push_new(info, &mut out); }
        let mut found = Vec::new();
        scan_plugin_root(&home.join(".cursor/plugins/cache"), "user", "compat-cache", &mut found);
        for info in found { push_new(info, &mut out); }
    }
    let mut found = Vec::new();
    scan_plugin_root(&root.join(".redchats/plugins"), "project", "local", &mut found);
    for info in found { push_new(info, &mut out); }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

mod copy;
pub(crate) mod marketplaces;

use marketplaces::marketplace_info_for;
use copy::{copy_tree_cap, git_clone, repo_stem, staging_dir};

pub(super) fn local_plugins_dir(home: &Path, root: &Path, scope: &str) -> PathBuf {
    if scope == "project" || scope == "team" {
        root.join(".redchats/plugins/local")
    } else {
        home.join(".redchats/plugins/local")
    }
}

pub(super) fn install_copy(src: &Path, home: &Path, root: &Path, scope: &str) -> Result<PluginInfo, String> {
    let manifest = manifest_value(src).ok_or_else(|| {
        "no plugin manifest found (expected plugin.json or .cursor-plugin/plugin.json)".to_owned()
    })?;
    let fallback = src.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let raw_name = manifest_name(&manifest).unwrap_or(fallback);
    let name = valid_repo_name(&raw_name)
        .map_err(|_| format!("invalid plugin name: {raw_name}"))?;
    let dest_root = local_plugins_dir(home, root, scope);
    let dest = dest_root.join(&name);
    if dest.exists() {
        return Err(format!("plugin already installed: {name}"));
    }
    fs::create_dir_all(&dest_root).map_err(|e| format!("cannot create plugins folder: {e}"))?;
    copy_tree_cap(src, &dest)?;
    plugin_info_for(&dest, if scope == "project" || scope == "team" { "project" } else { "user" }, "local")
        .ok_or_else(|| "installed plugin could not be read back".to_owned())
}

#[tauri::command]
pub fn agent_plugin_list(app: tauri::AppHandle, root: String) -> Result<Vec<PluginInfo>, String> {
    use tauri::Manager;
    let root = validate_root_dir(Path::new(&root))?;
    let home = app.path().home_dir().ok();
    Ok(plugin_list_inner(&root, home.as_deref()))
}


#[tauri::command]
pub fn agent_plugin_remove(app: tauri::AppHandle, root: String, path: String) -> Result<(), String> {
    use tauri::Manager;
    let root = validate_root_dir(Path::new(&root))?;
    let home = app.path().home_dir().map_err(|e| format!("home directory unavailable: {e}"))?;
    let target = Path::new(&path).canonicalize().map_err(|e| format!("plugin folder not found: {e}"))?;
    let roots = [
        home.join(".redchats/plugins/local"),
        home.join(".redchats/plugins/cache"),
        home.join(".cursor/plugins/local"),
        root.join(".redchats/plugins"),
    ];
    let fenced = roots.iter().any(|base| {
        base.canonicalize().is_ok_and(|base| target.starts_with(&base))
            && !target.to_string_lossy().contains("/marketplaces/")
    });
    if !fenced {
        return Err("refusing to remove a folder outside the plugin roots".to_owned());
    }
    fs::remove_dir_all(&target).map_err(|e| format!("cannot remove plugin folder: {e}"))
}

#[tauri::command]
pub async fn agent_plugin_install_local(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    root: String,
    scope: String,
) -> Result<Option<PluginInfo>, String> {
    use tauri::Manager;
    let root = validate_root_dir(Path::new(&root))?;
    let home = app.path().home_dir().map_err(|e| format!("home directory unavailable: {e}"))?;
    let picked = rfd::AsyncFileDialog::new()
        .set_title("Choose a plugin folder")
        .set_parent(&window)
        .pick_folder()
        .await;
    let Some(handle) = picked else { return Ok(None) };
    let src = handle.path().to_path_buf();
    let info = tauri::async_runtime::spawn_blocking(move || install_copy(&src, &home, &root, &scope))
        .await
        .map_err(|e| format!("plugin install task failed: {e}"))??;
    Ok(Some(info))
}

#[tauri::command]
pub fn agent_plugin_install_github(
    app: tauri::AppHandle,
    root: String,
    scope: String,
    url: String,
) -> Result<PluginInfo, String> {
    use tauri::Manager;
    let root = validate_root_dir(Path::new(&root))?;
    let home = app.path().home_dir().map_err(|e| format!("home directory unavailable: {e}"))?;
    let staging = staging_dir(&home, &repo_stem(&url));
    let _ = fs::remove_dir_all(&staging);
    let result = git_clone(&url, &staging).and_then(|()| {
        // Single-plugin repos carry their manifest at the root; a
        // marketplace repo with exactly one plugin installs that one.
        if manifest_value(&staging).is_some() {
            install_copy(&staging, &home, &root, &scope)
        } else if let Some(marketplace) = marketplace_info_for(&staging, "user")
            && marketplace.plugins.len() == 1
        {
            let entry = &marketplace.plugins[0];
            let src = staging.join(Path::new(&entry.source));
            install_copy(&src, &home, &root, &scope)
        } else {
            Err("no plugin manifest found in that repository (expected plugin.json or .cursor-plugin/plugin.json at the root)".to_owned())
        }
    });
    let _ = fs::remove_dir_all(&staging);
    result
}

#[cfg(test)]
mod tests;
