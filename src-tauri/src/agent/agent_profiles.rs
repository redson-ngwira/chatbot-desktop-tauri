use std::{collections::BTreeMap, fs, path::Path};

use redchats_skills::{loading::load_skill_file, packaging::is_valid_skill_name};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize, PartialEq, Serialize)]
pub(crate) struct AgentProfile {
    pub(super) name: String,
    pub(super) description: String,
    #[serde(skip)]
    pub(super) instructions: String,
}

pub(super) fn discover(root: Option<&Path>, home: Option<&Path>) -> Vec<AgentProfile> {
    let mut profiles = BTreeMap::new();
    for base in home.into_iter().chain(root) {
        let Ok(base) = base.canonicalize() else { continue };
        for relative in [".cursor/agents", ".redchats/agents"] {
            let Ok(dir) = base.join(relative).canonicalize() else { continue };
            if !dir.starts_with(&base) { continue; }
            let Ok(entries) = fs::read_dir(dir) else { continue };
            let mut paths: Vec<_> = entries.flatten().map(|entry| entry.path()).collect();
            paths.sort();
            for path in paths {
                if path.extension().and_then(|value| value.to_str()) != Some("md") ||
                    !fs::symlink_metadata(&path).is_ok_and(|meta| meta.is_file() && meta.len() <= 32_768)
                { continue; }
                let Ok(profile) = load_skill_file(&path) else { continue };
                if !is_valid_skill_name(&profile.name) || profile.name.len() > 64 || profile.body.contains('\0') ||
                    ["agent", "ask", "plan", "debug", "multitask", "canvas", "compact", "continue", "review", "side", "btw"].contains(&profile.name.as_str())
                { continue; }
                profiles.insert(profile.name.clone(), AgentProfile {
                    name: profile.name,
                    description: super::skill_catalog::bounded(&profile.description, 256),
                    instructions: profile.body,
                });
            }
        }
    }
    profiles.into_values().take(24).collect()
}
