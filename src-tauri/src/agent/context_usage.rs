//! Context-usage accounting for the composer ring/tray (Cursor
//! parity): measures what the desktop host actually assembles per
//! turn — system prompt, tool definitions, instruction sources
//! (rules), advertised skills, MCP descriptors, subagent
//! definitions, and the stored conversation — in bytes, converted
//! at the host budget heuristic of 3 bytes/token (the same ratio
//! `ModelInputLimits::transcript_budget` uses). The agent-turn
//! system prompt is backend-owned; the desktop prompt length is
//! the local proxy and the UI labels totals as estimates.

use std::path::Path;

use serde::{Deserialize, Serialize};
use tauri::{Manager, State};

use super::host::validate_root_dir;
use super::state::AgentState;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageSection {
    pub key: String,
    pub label: String,
    pub tokens: u64,
    pub bytes: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContextUsage {
    pub window_tokens: Option<u64>,
    pub total_tokens: u64,
    pub percent: Option<f64>,
    pub sections: Vec<UsageSection>,
    pub conversation_messages: usize,
    pub rule_files: Vec<String>,
    pub skill_names: Vec<String>,
}

fn tokens_for(bytes: usize) -> u64 {
    bytes.div_ceil(3) as u64
}

fn section(key: &str, label: &str, bytes: usize) -> UsageSection {
    UsageSection {
        tokens: tokens_for(bytes),
        key: key.to_owned(),
        label: label.to_owned(),
        bytes,
    }
}

/// Pure core: assemble the breakdown from host-measured bytes.
pub fn usage_from_parts(
    root: &Path,
    home: Option<&Path>,
    state: &AgentState,
    session_id: Option<&str>,
    system_prompt_bytes: usize,
    tool_specs_bytes: usize,
    window_tokens: Option<u64>,
) -> Result<ContextUsage, String> {
    let context = super::catalog::project_context_inner(root)?;
    let rules_bytes: usize = context.sources.iter().map(|s| s.text.len()).sum();
    // Home skills/agents ride along in real turns (the
    // code_project_context wrapper merges them); mirror that here.
    let mut skill_names: Vec<String> = context.skills.iter().map(|s| s.name.clone()).collect();
    let mut skills_bytes: usize = context.skills.iter()
        .map(|s| s.name.len() + s.description.len() + s.path.len())
        .sum();
    if let Some(home) = home {
        for summary in redchats_skills::discover(home).skills {
            if !skill_names.contains(&summary.name) {
                skills_bytes += summary.name.len() + summary.description.len() + summary.path.to_string_lossy().len();
                skill_names.push(summary.name);
            }
        }
    }
    let profiles = super::agent_profiles::discover(Some(root), home);
    let subagents_bytes: usize = profiles.iter()
        .map(|a| a.name.len() + a.description.len() + a.instructions.len())
        .sum();
    let mcp_bytes: usize = context.mcp_servers.iter()
        .map(|m| m.id.len() + m.name.len() + m.tools.iter().map(|t| t.qualified_name.len() + t.description.len()).sum::<usize>())
        .sum();

    let (conversation_bytes, conversation_messages) = match session_id {
        Some(id) => {
            let sessions = state.lock_sessions()?;
            let messages = sessions.messages(id);
            let bytes = messages.iter()
                .map(|m| serde_json::to_string(m).map(|s| s.len()).unwrap_or_default())
                .sum();
            (bytes, messages.len())
        }
        None => (0, 0),
    };

    let sections = vec![
        section("system", "System prompt", system_prompt_bytes),
        section("tools", "Tool definitions", tool_specs_bytes),
        section("rules", "Rules", rules_bytes),
        section("skills", "Skills", skills_bytes),
        section("mcp", "MCP & dynamic tools", mcp_bytes),
        section("subagents", "Subagent definitions", subagents_bytes),
        section("conversation", "Conversation", conversation_bytes),
    ];
    let total_tokens: u64 = sections.iter().map(|s| s.tokens).sum();
    let percent = window_tokens.filter(|w| *w > 0)
        .map(|w| total_tokens as f64 * 100.0 / w as f64);
    Ok(ContextUsage {
        rule_files: context.sources.iter().map(|s| s.path.clone()).collect(),
        skill_names,
        sections,
        window_tokens,
        percent,
        total_tokens,
        conversation_messages,
    })
}

/// `agent_context_usage`: measured breakdown for the composer ring.
#[tauri::command]
pub async fn agent_context_usage(
    app: tauri::AppHandle,
    api_state: State<'_, crate::api::AppState>,
    agent: State<'_, AgentState>,
    root: String,
    session_id: Option<String>,
    model: Option<String>,
) -> Result<ContextUsage, String> {
    let root = validate_root_dir(Path::new(&root))?;
    let home = app.path().home_dir().ok();
    let limits = super::sessions::model_input_limits(api_state.inner(), &app).await;
    let window = model.as_deref().and_then(|m| limits.input_tokens_for(m));
    let system_bytes = super::turns::client::gateway::agent_system_prompt(Some(&root.to_string_lossy())).len();
    let tool_bytes = serde_json::to_string(&super::tools::catalogue()).map(|s| s.len()).unwrap_or(0);
    usage_from_parts(
        &root,
        home.as_deref(),
        agent.inner(),
        session_id.as_deref(),
        system_bytes,
        tool_bytes,
        window,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp(tag: &str) -> PathBuf {
        static COUNTER: AtomicU64 = AtomicU64::new(0);
        let n = COUNTER.fetch_add(1, Ordering::Relaxed);
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos()).unwrap_or(0);
        let path = std::env::temp_dir().join(format!("redchats-ctx-{tag}-{}-{nanos}-{n}", std::process::id()));
        std::fs::create_dir_all(path.join(".redchats/skills/demo")).expect("temp root");
        path
    }

    #[test]
    fn usage_counts_rules_skills_and_conversation() {
        let root = temp("usage");
        std::fs::write(root.join("AGENTS.md"), "Always run the tests.\n").unwrap();
        std::fs::write(
            root.join(".redchats/skills/demo/SKILL.md"),
            "---\nname: demo\ndescription: Demo skill for tests\n---\nBody\n",
        ).unwrap();
        let state = AgentState::with_data_dir(root.join("state-data"));
        let session = {
            let mut sessions = state.lock_sessions().unwrap();
            sessions.create("Ctx", "now", None)
        };
        {
            let mut sessions = state.lock_sessions().unwrap();
            let record = redchats_agent_core::session::convert::protocol_message_to_record(
                redchats_protocol::Message::User { mode: None, id: "u1".into(), text: "hello context".into() },
            );
            sessions.engine_mut().append_message(&session.id, record, "now");
        }
        let usage = usage_from_parts(&root, None, &state, Some(&session.id), 300, 3_000, Some(10_000))
            .expect("usage");
        let by_key = |key: &str| usage.sections.iter().find(|s| s.key == key).expect("section");
        assert_eq!(by_key("system").tokens, 100);
        assert_eq!(by_key("tools").tokens, 1_000);
        assert!(by_key("rules").bytes > 0, "{usage:?}");
        assert!(by_key("skills").bytes > 0);
        assert!(by_key("conversation").bytes > 0);
        assert_eq!(usage.conversation_messages, 1);
        assert!(usage.total_tokens > 1_100);
        assert_eq!(usage.window_tokens, Some(10_000));
        assert!(usage.percent.unwrap() > 11.0 && usage.percent.unwrap() < 100.0);
        assert!(usage.skill_names.contains(&"demo".to_owned()));
        std::fs::remove_dir_all(&root).ok();
    }
}
