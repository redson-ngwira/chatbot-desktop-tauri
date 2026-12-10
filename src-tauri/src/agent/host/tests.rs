// Unit tests for `super` (moved verbatim from the inline `#[cfg(test)]` module).
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp_dir(tag: &str) -> PathBuf {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-agent-host-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        fs_remove(&dir);
        std::fs::create_dir_all(&dir).expect("mkdir temp root");
        dir
    }

    fn fs_remove(dir: &Path) {
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn validate_accepts_dir_and_rejects_file_missing_and_empty() {
        let dir = temp_dir("root");
        let file = dir.join("a.txt");
        std::fs::write(&file, "x").expect("write");
        assert!(validate_root_dir(&dir).is_ok());
        assert!(validate_root_dir(&file).is_err(), "a file is not a root");
        assert!(validate_root_dir(&dir.join("missing")).is_err());
        assert!(validate_root_dir(Path::new("")).is_err());
        fs_remove(&dir);
    }

    #[test]
    fn reopen_reports_leaf_name_and_canonical_path() {
        let base = temp_dir("reopen");
        let root = base.join("myproj");
        std::fs::create_dir_all(&root).expect("mkdir proj");
        let info = reopen_inner(&root).expect("reopen");
        assert_eq!(info.name, "myproj");
        assert!(
            Path::new(&info.path).is_absolute(),
            "canonical root is absolute: {}",
            info.path
        );
        assert!(reopen_inner(Path::new("/definitely/missing/redchats")).is_err());
        fs_remove(&base);
    }

    #[test]
    fn account_required_and_empty_registry_facts_hold() {
        assert!(require_account("").is_err());
        assert!(require_account("  ").is_err());
        assert!(require_account("acct").is_ok());
        let state = AgentState::with_store_path(temp_dir("registry-empty").join("threads.json"));
        assert_eq!(root_inner(&state), None);
        assert!(projects_inner(&state).is_empty());
    }

    #[test]
    fn registry_records_reopen_root_projects_and_reloads() {
        let base = temp_dir("registry");
        let first = base.join("first-proj");
        let second = base.join("second-proj");
        std::fs::create_dir_all(&first).expect("mkdir first");
        std::fs::create_dir_all(&second).expect("mkdir second");
        let store = base.join("threads.json");

        let state = AgentState::with_store_path(store.clone());
        assert_eq!(root_inner(&state), None, "empty before any open");
        let opened = reopen_and_record_inner(&state, &first).expect("reopen first");
        assert_eq!(root_inner(&state).as_deref(), Some(opened.path.as_str()));
        reopen_and_record_inner(&state, &second).expect("reopen second");
        // Most-recent-first; re-recording the first moves it back up.
        let listed = projects_inner(&state);
        assert_eq!(listed.len(), 2);
        assert!(listed[0].path.ends_with("second-proj"), "{}", listed[0].path);
        reopen_and_record_inner(&state, &first).expect("reopen first again");
        let listed = projects_inner(&state);
        assert_eq!(listed.len(), 2, "deduped by path");
        assert!(listed[0].path.ends_with("first-proj"), "{}", listed[0].path);

        // Persisted beside the store; a fresh state reloads it.
        assert!(base.join("projects.json").exists());
        let reloaded = AgentState::with_store_path(store);
        assert_eq!(projects_inner(&reloaded), projects_inner(&state));
        assert_eq!(
            root_inner(&reloaded).as_deref(),
            Some(listed[0].path.as_str())
        );
        fs_remove(&base);
    }

    #[test]
    fn worktree_list_and_guarded_switch_on_temp_repo() {
        use std::process::Command as Proc;
        fn git(dir: &Path, args: &[&str]) -> bool {
            Proc::new("git")
                .args(args)
                .current_dir(dir)
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
        }
        let base = temp_dir("wt");
        let repo = base.join("repo");
        if std::fs::create_dir_all(&repo).is_err() || !git(&repo, &["init", "-q"]) {
            return; // git unavailable here; pure guard tests live in the crate
        }
        git(&repo, &["config", "user.email", "t@example.com"]);
        git(&repo, &["config", "user.name", "T"]);
        std::fs::write(repo.join("a.txt"), "a\n").expect("write a");
        git(&repo, &["add", "."]);
        git(&repo, &["commit", "-qm", "init"]);
        let other = base.join("other");
        let listed = worktrees_inner(&repo).expect("list worktrees");
        assert!(!listed.is_empty());
        let target = listed[0].path.clone();
        let agent = AgentState::with_store_path(base.join("threads.json"));
        assert!(
            switch_inner(&agent, &repo, &target, true).is_err(),
            "editor-dirty switch refused before any root change"
        );
        assert!(
            switch_inner(&agent, &repo, "/definitely/not/a/worktree", false).is_err(),
            "unknown worktree refused"
        );
        assert_eq!(root_inner(&agent), None, "refused switches record nothing");
        if git(&repo, &["worktree", "add", "-q", &other.to_string_lossy()]) {
            // An active run in the live registry refuses the switch.
            agent.lock_runs().unwrap().insert(
                "run-1".to_owned(),
                super::super::state::RunRecord {
                    account: "acct".to_owned(),
                    root: repo.to_string_lossy().into_owned(),
                    mode: redchats_code_core::policy::AgentMode::Build,
                    permissions: redchats_code_core::policy::Permissions::default(),
                    seq: 1,
                },
            );
            assert!(
                switch_inner(&agent, &repo, &other.to_string_lossy(), false).is_err(),
                "run-busy switch refused"
            );
            agent.lock_runs().unwrap().remove("run-1");
            let switched =
                switch_inner(&agent, &repo, &other.to_string_lossy(), false).expect("clean switch");
            assert_eq!(switched.path, other.to_string_lossy().into_owned());
            assert!(Path::new(&switched.root).is_dir());
            assert_eq!(
                root_inner(&agent).as_deref(),
                Some(switched.root.as_str()),
                "successful switch records the target as current root"
            );
        }
        fs_remove(&base);
    }

    #[test]
    fn project_info_wire_shape_is_camel_case() {
        let info = project_info(Path::new("/x/y/proj"));
        let json = serde_json::to_string(&info).expect("serialize");
        assert!(json.contains("\"path\":\"/x/y/proj\""), "{json}");
        assert!(json.contains("\"name\":\"proj\""), "{json}");
    }

    #[test]
    fn forget_removes_entry_persists_and_returns_remaining() {
        let base = temp_dir("forget");
        let first = base.join("first-proj");
        let second = base.join("second-proj");
        std::fs::create_dir_all(&first).expect("mkdir first");
        std::fs::create_dir_all(&second).expect("mkdir second");
        let store = base.join("threads.json");
        let state = AgentState::with_store_path(store.clone());
        // Pre-populate via record_project directly (canonical infos,
        // as the real open/reopen flow records them).
        record_project(&state, &reopen_inner(&first).expect("info first"));
        record_project(&state, &reopen_inner(&second).expect("info second"));
        record_project(&state, &reopen_inner(&first).expect("info first again"));
        assert_eq!(projects_inner(&state).len(), 2, "deduped by path");

        let remaining = forget_project_inner(&state, &first).expect("forget first");
        assert_eq!(remaining.len(), 1);
        assert!(remaining[0].path.ends_with("second-proj"), "{}", remaining[0].path);
        assert_eq!(projects_inner(&state), remaining);
        assert_eq!(root_inner(&state).as_deref(), Some(remaining[0].path.as_str()));

        // Persisted: a fresh state over the same store agrees.
        let reloaded = AgentState::with_store_path(store);
        assert_eq!(projects_inner(&reloaded), remaining);

        // Invalid roots cannot be forgotten (validate runs first).
        assert!(forget_project_inner(&state, &base.join("missing")).is_err());
        let file = base.join("a.txt");
        std::fs::write(&file, "x").expect("write");
        assert!(forget_project_inner(&state, &file).is_err());
        fs_remove(&base);
    }

    #[test]
    fn forget_absent_valid_root_is_harmless() {
        let base = temp_dir("forget-absent");
        let kept = base.join("kept-proj");
        let absent = base.join("absent-proj");
        std::fs::create_dir_all(&kept).expect("mkdir kept");
        std::fs::create_dir_all(&absent).expect("mkdir absent");
        let state = AgentState::with_store_path(base.join("threads.json"));
        record_project(&state, &reopen_inner(&kept).expect("info kept"));
        let before = projects_inner(&state);
        let after = forget_project_inner(&state, &absent).expect("forget absent");
        assert_eq!(after, before, "absent forget leaves the list unchanged");
        assert_eq!(root_inner(&state), before.first().map(|info| info.path.clone()));
        fs_remove(&base);
    }

    #[test]
    fn forget_tolerates_corrupt_projects_file() {
        let base = temp_dir("forget-corrupt");
        let root = base.join("proj");
        std::fs::create_dir_all(&root).expect("mkdir proj");
        std::fs::write(base.join("projects.json"), "not json").expect("write corrupt");
        let state = AgentState::with_store_path(base.join("threads.json"));
        assert!(projects_inner(&state).is_empty(), "corrupt store loads empty");
        let remaining = forget_project_inner(&state, &root).expect("forget over corrupt");
        assert!(remaining.is_empty());
        fs_remove(&base);
    }

    #[test]
    fn select_makes_root_most_recent() {
        let base = temp_dir("select");
        let first = base.join("first-proj");
        let second = base.join("second-proj");
        std::fs::create_dir_all(&first).expect("mkdir first");
        std::fs::create_dir_all(&second).expect("mkdir second");
        let state = AgentState::with_store_path(base.join("threads.json"));
        record_project(&state, &reopen_inner(&first).expect("info first"));
        record_project(&state, &reopen_inner(&second).expect("info second"));
        assert!(projects_inner(&state)[0].path.ends_with("second-proj"));
        // `code_select_project` core: validate + record (most-recent).
        let picked = reopen_and_record_inner(&state, &first).expect("select first");
        let listed = projects_inner(&state);
        assert_eq!(listed.len(), 2, "deduped by path");
        assert_eq!(listed[0], picked);
        assert_eq!(root_inner(&state).as_deref(), Some(picked.path.as_str()));
        fs_remove(&base);
    }
