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
        // `.redchats/agents`, `.cursor/agents`, plus plugin agent folders.
        for dir_path in super::home_layout::component_dirs(&base, "agents").into_iter().rev() {
            let Ok(dir) = dir_path.canonicalize() else { continue };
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp(tag: &str) -> std::path::PathBuf {
        static COUNTER: AtomicU64 = AtomicU64::new(0);
        let n = COUNTER.fetch_add(1, Ordering::Relaxed);
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos()).unwrap_or(0);
        let path = std::env::temp_dir().join(format!("redchats-agents-{tag}-{}-{nanos}-{n}", std::process::id()));
        std::fs::create_dir_all(&path).expect("temp dir");
        path
    }

    #[test]
    fn plugin_agent_folders_are_discovered_and_redchats_wins() {
        let root = temp("plugin");
        let plugin_agents = root.join(".redchats/plugins/local/demo/agents");
        std::fs::create_dir_all(&plugin_agents).unwrap();
        std::fs::write(plugin_agents.join("helper.md"), "---\nname: helper\ndescription: From plugin\n---\nPlugin body\n").unwrap();
        let own_agents = root.join(".redchats/agents");
        std::fs::create_dir_all(&own_agents).unwrap();
        std::fs::write(own_agents.join("helper.md"), "---\nname: helper\ndescription: Own folder\n---\nOwn body\n").unwrap();
        let profiles = discover(Some(&root), None);
        let helper = profiles.iter().find(|p| p.name == "helper").expect("helper profile");
        assert_eq!(helper.description, "Own folder");
        assert_eq!(helper.instructions, "Own body\n");
        std::fs::remove_dir_all(&root).ok();
    }
}
