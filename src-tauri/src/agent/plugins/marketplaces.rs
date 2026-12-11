//! Marketplace listing/import/install-from commands.

use std::fs;
use std::path::{Path, PathBuf};

use super::copy::git_clone;
use crate::agent::host::validate_root_dir;
use super::*;

pub(super) fn marketplace_value(dir: &Path) -> Option<serde_json::Value> {
    read_json_rel(dir, &[".cursor-plugin/marketplace.json", "marketplace.json", ".redchats-plugin/marketplace.json"])
}

pub(super) fn marketplace_info_for(dir: &Path, scope: &str) -> Option<MarketplaceInfo> {
    let value = marketplace_value(dir)?;
    let fallback = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let name = value.get("name").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty())
        .map(str::to_owned).unwrap_or(fallback);
    let mut plugins = Vec::new();
    if let Some(entries) = value.get("plugins").and_then(|v| v.as_array()) {
        for entry in entries {
            let Some(pname) = entry.get("name").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()) else { continue };
            let text = |key: &str| entry.get(key).and_then(|v| v.as_str()).unwrap_or("").trim().to_owned();
            plugins.push(MarketplaceEntry {
                source: {
                    let source = text("source");
                    if source.is_empty() { format!("./plugins/{pname}") } else { source }
                },
                category: {
                    let category = text("category");
                    (!category.is_empty()).then_some(category)
                },
                description: text("description"),
                version: text("version"),
                name: pname.to_owned(),
            });
        }
    }
    Some(MarketplaceInfo {
        path: dir.to_string_lossy().into_owned(),
        scope: scope.to_owned(),
        name,
        plugins,
    })
}

pub(super) fn marketplaces_root(home: &Path, root: &Path, scope: &str) -> PathBuf {
    if scope == "project" || scope == "team" {
        root.join(".redchats/plugins/marketplaces")
    } else {
        home.join(".redchats/plugins/marketplaces")
    }
}

/// Marketplaces available to install from (user, compat, project).
pub fn marketplace_list_inner(root: &Path, home: Option<&Path>) -> Vec<MarketplaceInfo> {
    let mut out: Vec<MarketplaceInfo> = Vec::new();
    let mut seen: BTreeSet<String> = BTreeSet::new();
    let mut scan = |base: &Path, scope: &str, out: &mut Vec<MarketplaceInfo>| {
        for dir in subdirs(&base.join("plugins/marketplaces")) {
            if let Some(info) = marketplace_info_for(&dir, scope)
                && seen.insert(info.name.clone())
            {
                out.push(info);
            }
        }
    };
    if let Some(home) = home {
        scan(&home.join(".redchats"), "user", &mut out);
        scan(&home.join(".cursor"), "user", &mut out);
    }
    scan(&root.join(".redchats"), "project", &mut out);
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

pub(super) fn require_folder_name(name: &str) -> Result<String, String> {
    valid_repo_name(name)
}

#[tauri::command]
pub fn agent_marketplace_list(app: tauri::AppHandle, root: String) -> Result<Vec<MarketplaceInfo>, String> {
    use tauri::Manager;
    let root = validate_root_dir(Path::new(&root))?;
    let home = app.path().home_dir().ok();
    Ok(marketplace_list_inner(&root, home.as_deref()))
}

#[tauri::command]
pub fn agent_marketplace_import_github(
    app: tauri::AppHandle,
    root: String,
    scope: String,
    url: String,
) -> Result<MarketplaceInfo, String> {
    use tauri::Manager;
    let root = validate_root_dir(Path::new(&root))?;
    let home = app.path().home_dir().map_err(|e| format!("home directory unavailable: {e}"))?;
    let name = require_folder_name(&repo_stem(&url))?;
    let dest = marketplaces_root(&home, &root, &scope).join(&name);
    if dest.exists() {
        return Err(format!("marketplace already imported: {name}"));
    }
    fs::create_dir_all(dest.parent().expect("marketplaces parent"))
        .map_err(|e| format!("cannot create marketplaces folder: {e}"))?;
    git_clone(&url, &dest).inspect_err(|_| {
        let _ = fs::remove_dir_all(&dest);
    })?;
    let _ = fs::remove_dir_all(dest.join(".git"));
    marketplace_info_for(&dest, if scope == "project" || scope == "team" { "project" } else { "user" })
        .filter(|info| !info.plugins.is_empty() || marketplace_value(&dest).is_some())
        .ok_or_else(|| {
            let _ = fs::remove_dir_all(&dest);
            "no marketplace manifest found in that repository (expected .cursor-plugin/marketplace.json)".to_owned()
        })
}

#[tauri::command]
pub async fn agent_marketplace_import_disk(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    root: String,
    scope: String,
) -> Result<Option<MarketplaceInfo>, String> {
    use tauri::Manager;
    let root = validate_root_dir(Path::new(&root))?;
    let home = app.path().home_dir().map_err(|e| format!("home directory unavailable: {e}"))?;
    let picked = rfd::AsyncFileDialog::new()
        .set_title("Choose a marketplace folder")
        .set_parent(&window)
        .pick_folder()
        .await;
    let Some(handle) = picked else { return Ok(None) };
    let src = handle.path().to_path_buf();
    if marketplace_value(&src).is_none() {
        return Err("no marketplace manifest found in that folder (expected .cursor-plugin/marketplace.json)".to_owned());
    }
    let stem = src.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let name = require_folder_name(&stem)?;
    let dest = marketplaces_root(&home, &root, &scope).join(&name);
    if dest.exists() {
        return Err(format!("marketplace already imported: {name}"));
    }
    fs::create_dir_all(dest.parent().expect("marketplaces parent"))
        .map_err(|e| format!("cannot create marketplaces folder: {e}"))?;
    copy_tree_cap(&src, &dest)?;
    Ok(marketplace_info_for(&dest, if scope == "project" || scope == "team" { "project" } else { "user" }))
}

#[tauri::command]
pub fn agent_marketplace_create(
    app: tauri::AppHandle,
    root: String,
    scope: String,
    name: String,
) -> Result<MarketplaceInfo, String> {
    use tauri::Manager;
    let root = validate_root_dir(Path::new(&root))?;
    let home = app.path().home_dir().map_err(|e| format!("home directory unavailable: {e}"))?;
    let name = require_folder_name(&name)?;
    let dest = marketplaces_root(&home, &root, &scope).join(&name);
    if dest.exists() {
        return Err(format!("marketplace already exists: {name}"));
    }
    let manifest_dir = dest.join(".cursor-plugin");
    fs::create_dir_all(&manifest_dir).map_err(|e| format!("cannot create marketplace folder: {e}"))?;
    let body = serde_json::json!({ "name": name, "plugins": [] });
    fs::write(manifest_dir.join("marketplace.json"), serde_json::to_string_pretty(&body).unwrap_or_default())
        .map_err(|e| format!("cannot write marketplace manifest: {e}"))?;
    marketplace_info_for(&dest, if scope == "project" || scope == "team" { "project" } else { "user" })
        .ok_or_else(|| "marketplace could not be read back".to_owned())
}

#[tauri::command]
pub fn agent_plugin_install_from_marketplace(
    app: tauri::AppHandle,
    root: String,
    scope: String,
    marketplace_path: String,
    plugin_name: String,
) -> Result<PluginInfo, String> {
    use tauri::Manager;
    let root = validate_root_dir(Path::new(&root))?;
    let home = app.path().home_dir().map_err(|e| format!("home directory unavailable: {e}"))?;
    let market_dir = Path::new(&marketplace_path).canonicalize()
        .map_err(|e| format!("marketplace not found: {e}"))?;
    let roots = [
        home.join(".redchats/plugins/marketplaces"),
        root.join(".redchats/plugins/marketplaces"),
    ];
    let fenced = roots.iter().any(|base| {
        base.canonicalize().is_ok_and(|base| market_dir.starts_with(&base))
    }) || home.join(".cursor/plugins/marketplaces").canonicalize()
        .is_ok_and(|base| market_dir.starts_with(&base));
    if !fenced {
        return Err("refusing to install from a folder outside the marketplaces roots".to_owned());
    }
    let info = marketplace_info_for(&market_dir, "user")
        .ok_or_else(|| "marketplace manifest could not be read".to_owned())?;
    let entry = info.plugins.iter().find(|p| p.name == plugin_name)
        .ok_or_else(|| format!("plugin not found in marketplace: {plugin_name}"))?;
    let src = market_dir.join(Path::new(&entry.source));
    let src = src.canonicalize().map_err(|e| format!("plugin source not found: {e}"))?;
    if !src.starts_with(&market_dir) {
        return Err("plugin source escapes the marketplace folder".to_owned());
    }
    install_copy(&src, &home, &root, &scope)
}
