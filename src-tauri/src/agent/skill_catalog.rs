use std::{collections::BTreeMap, fs, io, path::Path};

use redchats_skills::{
    discovery::{MAX_SKILL_BYTES, SkillSummary},
    loading::{SKILL_FILENAME, load_skill},
    packaging::validate_skill_dir,
};
use serde::Serialize;
use tauri::{Manager, WebviewWindow};

#[derive(Serialize)]
pub(super) struct TurnSkill {
    pub(super) name: String,
    pub(super) description: String,
    pub(super) path: Option<String>,
    pub(super) instructions: Option<String>,
}

pub(super) fn bounded(text: &str, limit: usize) -> String {
    let mut end = text.len().min(limit);
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    text[..end].replace('\0', "")
}

pub(super) fn turn_skills(root: Option<&Path>, home: Option<&Path>, prompt: &str) -> Vec<TurnSkill> {
    let prompt = if prompt.starts_with("<side-chat-context>\n") {
        prompt.split_once("\n</side-chat-context>\n\n").map_or(prompt, |(_, question)| question)
    } else {
        prompt
    };
    let selected = prompt.split_whitespace().next()
        .and_then(|token| token.strip_prefix('/'))
        .filter(|name| !["canvas", "compact", "continue", "review", "side", "btw"].contains(name));

    let mut entries = BTreeMap::<String, (SkillSummary, bool)>::new();
    if let Some(home) = home.filter(|_| selected.is_some()) {
        for skill in redchats_skills::discover(home).skills {
            if Some(skill.name.as_str()) == selected {
                entries.insert(skill.name.clone(), (skill, false));
            }
        }
    }
    let root = root.and_then(|root| root.canonicalize().ok());
    if let Some(root) = &root {
        for skill in redchats_skills::discover(root).skills {
            entries.insert(skill.name.clone(), (skill, true));
        }
    }

    let mut guidance = Vec::new();
    if let Some((skill, project)) = selected.and_then(|name| entries.remove(name)) {
        if let Ok(loaded) = load_skill(&skill.dir) {
            guidance.push(TurnSkill {
                path: project.then(|| relative_path(root.as_deref(), &skill.path)).flatten(),
                name: skill.name,
                description: bounded(&skill.description, 256),
                instructions: Some(bounded(&loaded.body, 8192)),
            });
        }
    }
    for (skill, _) in entries.into_values()
        .filter(|(skill, project)| *project && !skill.model_invocation_disabled)
        .take(24 - guidance.len())
    {
        if let Some(path) = relative_path(root.as_deref(), &skill.path) {
            guidance.push(TurnSkill {
                name: skill.name,
                description: bounded(&skill.description, 256),
                path: Some(path),
                instructions: None,
            });
        }
    }
    guidance
}

const COMMAND_BUILTINS: &[&str] = &["canvas", "compact", "continue", "review", "side", "btw"];

fn command_description(text: &str) -> String {
    for line in text.lines() {
        let line = line.trim();
        if let Some(value) = line.strip_prefix("description:") {
            let value = value.trim().trim_matches(['"', '\'', '`']);
            if !value.is_empty() {
                return bounded(value, 256);
            }
        }
    }
    for line in text.lines() {
        let line = line.trim().trim_start_matches('#').trim();
        if !line.is_empty() && !line.starts_with("---") {
            return bounded(line, 256);
        }
    }
    String::new()
}

fn command_files(base: &Path) -> Vec<std::path::PathBuf> {
    let mut out = Vec::new();
    let mut seen = std::collections::BTreeSet::new();
    for dir in crate::agent::home_layout::component_dirs(base, "commands") {
        let Ok(entries) = fs::read_dir(&dir) else { continue };
        let mut paths: Vec<std::path::PathBuf> = entries.flatten().map(|e| e.path()).filter(|p| {
            p.extension().and_then(|v| v.to_str()) == Some("md")
                && fs::symlink_metadata(p).is_ok_and(|m| m.is_file() && !m.file_type().is_symlink() && m.len() <= 256 * 1024)
        }).collect();
        paths.sort();
        for path in paths {
            let Some(stem) = path.file_stem().map(|s| s.to_string_lossy().into_owned()) else { continue };
            if stem.is_empty() || stem.len() > 64 || !stem.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
                continue;
            }
            if seen.insert(stem) {
                out.push(path);
            }
        }
    }
    out
}

/// Folder commands (`.redchats/commands`, `.cursor/commands`, and
/// plugin command folders; project first, then home). A leading
/// `/<name>` token loads that command's instructions for the turn,
/// mirroring selected skills; other project commands are listed
/// by name only. Built-in slash commands never resolve here.
pub(super) fn turn_commands(root: Option<&Path>, home: Option<&Path>, prompt: &str) -> Vec<TurnSkill> {
    let prompt = if prompt.starts_with("<side-chat-context>\n") {
        prompt.split_once("\n</side-chat-context>\n\n").map_or(prompt, |(_, question)| question)
    } else {
        prompt
    };
    let selected = prompt.split_whitespace().next()
        .and_then(|token| token.strip_prefix('/'))
        .filter(|name| !COMMAND_BUILTINS.contains(name) && !name.is_empty());
    let root = root.and_then(|root| root.canonicalize().ok());
    let mut files: Vec<(std::path::PathBuf, bool)> = Vec::new();
    if let Some(root) = &root {
        files.extend(command_files(root).into_iter().map(|path| (path, true)));
    }
    if let Some(home) = home {
        // Skip the home scan when it is the same tree as the project root.
        let home_canonical = home.canonicalize().ok();
        if home_canonical.is_none() || home_canonical != root {
            files.extend(command_files(home).into_iter().map(|path| (path, false)));
        }
    }
    let mut guidance = Vec::new();
    for (path, project) in &files {
        let Some(stem) = path.file_stem().map(|s| s.to_string_lossy().into_owned()) else { continue };
        let is_selected = selected == Some(stem.as_str());
        if is_selected {
            let Ok(text) = fs::read_to_string(path) else { continue };
            if text.contains('\0') { continue; }
            guidance.push(TurnSkill {
                description: bounded(&command_description(&text), 256),
                path: project.then(|| relative_path(root.as_deref(), path)).flatten(),
                instructions: Some(bounded(&text, 8192)),
                name: stem,
            });
        }
    }
    if guidance.is_empty() {
        for (path, project) in files.iter().take(24) {
            if !project { continue; }
            let Some(stem) = path.file_stem().map(|s| s.to_string_lossy().into_owned()) else { continue };
            let description = fs::read_to_string(path).map(|text| command_description(&text)).unwrap_or_default();
            guidance.push(TurnSkill {
                path: relative_path(root.as_deref(), path),
                instructions: None,
                description,
                name: stem,
            });
        }
    }
    guidance
}

fn relative_path(root: Option<&Path>, file: &Path) -> Option<String> {
    let relative = file.strip_prefix(root?).ok()?;
    let parts = relative.iter().map(|part| part.to_str()).collect::<Option<Vec<_>>>()?;
    let path = parts.join("/");
    (path.len() <= 1024 && !path.contains([':', '\\']) && !path.chars().any(char::is_control))
        .then_some(path)
}

fn copy_resources(source: &Path, target: &Path, depth: usize, entries: &mut usize, bytes: &mut u64) -> io::Result<()> {
    if depth > 8 {
        return Err(io::Error::other("Skill folders may be at most eight levels deep."));
    }
    for entry in fs::read_dir(source)? {
        let entry = entry?;
        if entry.file_name() == ".git" { continue; }
        let kind = entry.file_type()?;
        let destination = target.join(entry.file_name());
        *entries += 1;
        if *entries > 128 {
            return Err(io::Error::other("Skill folders may contain at most 128 entries."));
        }
        if kind.is_dir() {
            fs::create_dir(&destination)?;
            copy_resources(&entry.path(), &destination, depth + 1, entries, bytes)?;
        } else if kind.is_file() {
            use std::io::Read;
            let mut source = fs::File::open(entry.path())?.take(*bytes + 1);
            let mut target = fs::OpenOptions::new().write(true).create_new(true).open(destination)?;
            let copied = io::copy(&mut source, &mut target)?;
            if copied > *bytes {
                return Err(io::Error::other("Skill folders may contain at most 8 MiB."));
            }
            *bytes -= copied;
        } else {
            return Err(io::Error::other("Skill folders must contain regular files and directories."));
        }
    }
    Ok(())
}

fn install_skill(source: &Path, root: &Path) -> io::Result<String> {
    let manifest = fs::symlink_metadata(source.join(SKILL_FILENAME))?;
    if !manifest.is_file() || manifest.len() > MAX_SKILL_BYTES {
        return Err(io::Error::other("Choose a folder with a regular SKILL.md file of at most 256 KiB."));
    }
    let skill = validate_skill_dir(source).map_err(io::Error::other)?;
    if skill.name.len() > 64 {
        return Err(io::Error::other("Skill names may have at most 64 characters."));
    }
    let source = source.canonicalize()?;
    let root = root.canonicalize()?;
    let redchats = root.join(".redchats");
    let skills = redchats.join("skills");
    for dir in [&redchats, &skills] {
        match fs::create_dir(dir) {
            Ok(()) => (),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => (),
            Err(error) => return Err(error),
        }
        if !fs::symlink_metadata(dir)?.is_dir() {
            return Err(io::Error::other("The Redchats skills location must be a regular directory."));
        }
    }
    if skills.starts_with(&source) {
        return Err(io::Error::other("Select an individual skill folder."));
    }
    let target = skills.join(&skill.name);
    fs::create_dir(&target)?;
    let mut entries = 0;
    let mut bytes = 8 * 1024 * 1024;
    // Publish the manifest last so discovery never exposes a partial installation.
    let staging = target.join(".importing");
    let installed = fs::create_dir(&staging).and_then(|()| {
        copy_resources(&source, &staging, 0, &mut entries, &mut bytes)?;
        let copied = load_skill(&staging).map_err(io::Error::other)?;
        if copied.name != skill.name || copied.description != skill.description || copied.body != skill.body
            || copied.model_invocation_disabled != skill.model_invocation_disabled
        {
            return Err(io::Error::other("The skill manifest changed during import. Try again."));
        }
        for entry in fs::read_dir(&staging)? {
            let entry = entry?;
            if entry.file_name() != SKILL_FILENAME {
                fs::rename(entry.path(), target.join(entry.file_name()))?;
            }
        }
        fs::rename(staging.join(SKILL_FILENAME), target.join(SKILL_FILENAME))?;
        fs::remove_dir(&staging)
    });
    if let Err(error) = installed {
        let _ = fs::remove_dir_all(target);
        return Err(error);
    }
    Ok(skill.name)
}

#[tauri::command]
pub async fn agent_install_skill_folder(window: WebviewWindow, root: String) -> Result<Option<String>, String> {
    if window.label() != "main" {
        return Err("Open the Agent workspace to import a skill.".into());
    }
    let root = super::host::validate_root_dir(Path::new(&root))?;
    if window.app_handle().path().home_dir().ok().and_then(|home| home.canonicalize().ok()).as_ref() == Some(&root) {
        return Err("Open a project folder to import a skill.".into());
    }
    let Some(folder) = rfd::AsyncFileDialog::new().set_title("Choose a skill folder")
        .set_parent(&window).pick_folder().await else { return Ok(None) };
    let source = folder.path().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || install_skill(&source, &root))
        .await.map_err(|error| error.to_string())?
        .map(Some).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp(tag: &str) -> std::path::PathBuf {
        static COUNTER: AtomicU64 = AtomicU64::new(0);
        let n = COUNTER.fetch_add(1, Ordering::Relaxed);
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos()).unwrap_or(0);
        let path = std::env::temp_dir().join(format!("redchats-commands-{tag}-{}-{nanos}-{n}", std::process::id()));
        fs::create_dir_all(path.join(".redchats/commands")).expect("commands dir");
        path
    }

    #[test]
    fn selected_command_loads_instructions_and_builtins_do_not() {
        let root = temp("select");
        fs::write(root.join(".redchats/commands/ship.md"), "# Ship\nRun the ship flow.\n").unwrap();
        let loaded = turn_commands(Some(&root), None, "/ship please");
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].name, "ship");
        assert!(loaded[0].instructions.as_deref().is_some_and(|t| t.contains("ship flow")));
        assert!(turn_commands(Some(&root), None, "/canvas board").iter().all(|c| c.instructions.is_none()));
        // No selection: project commands are listed by name only.
        let listed = turn_commands(Some(&root), None, "hello there");
        assert_eq!(listed.len(), 1);
        assert!(listed[0].instructions.is_none());
        fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn home_command_loads_without_project_path() {
        let root = temp("proj");
        let home = temp("home");
        fs::create_dir_all(home.join(".redchats/commands")).unwrap();
        fs::write(home.join(".redchats/commands/deploy.md"), "Deploy steps.\n").unwrap();
        let loaded = turn_commands(Some(&root), Some(&home), "/deploy now");
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].name, "deploy");
        assert!(loaded[0].path.is_none());
        fs::remove_dir_all(&root).ok();
        fs::remove_dir_all(&home).ok();
    }
}
