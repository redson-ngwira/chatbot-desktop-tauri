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
