// Unit tests for `super` (moved verbatim from the inline `#[cfg(test)]` module).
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
