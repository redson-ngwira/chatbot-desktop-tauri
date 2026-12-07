//! Host search wrapper tests (RP-F7 overlay/generation + F22 mode dispatch).

use super::*;
use std::fs;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

fn temp(tag: &str) -> PathBuf {
    static N: AtomicU64 = AtomicU64::new(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-code-search-{tag}-{}-{}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("src")).unwrap();
    dir
}

#[test]
fn overlay_off_has_zero_proposed_overlay_on_flags_only_overlay_files() {
    let root = temp("root");
    fs::write(root.join("src/a.txt"), "needle on disk\n").unwrap();
    let cancel = AtomicBool::new(false);
    let mut overlay: BTreeMap<PathBuf, String> = BTreeMap::new();
    overlay.insert(PathBuf::from("src/b.txt"), "needle proposed\n".into());
    let off = search_at(&root, "needle", None, None, &BTreeMap::new(), &cancel, 1).unwrap();
    assert!(
        off.matches.iter().all(|m| !m.proposed),
        "overlay-off: no proposed"
    );
    assert_eq!(off.matches.len(), 1);
    let on = search_at(&root, "needle", None, None, &overlay, &cancel, 2).unwrap();
    let proposed: Vec<&str> = on
        .matches
        .iter()
        .filter(|m| m.proposed)
        .map(|m| m.path.as_str())
        .collect();
    assert_eq!(proposed, vec!["src/b.txt"]);
    assert!(
        on.matches
            .iter()
            .any(|m| m.path == "src/a.txt" && !m.proposed)
    );
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn ranking_and_omitted_count_are_honest() {
    let root = temp("rank");
    fs::write(root.join("src/needle.rs"), "x\n").unwrap();
    fs::write(root.join("src/a-needle-b.rs"), "x\n").unwrap();
    let cancel = AtomicBool::new(false);
    let found = find_paths_at(&root, "needle", None, &cancel, 7).unwrap();
    assert_eq!(found.generation, 7);
    assert_eq!(found.paths[0], "src/needle.rs", "exact name ranks first");
    let cancelled = AtomicBool::new(true);
    assert!(search_at(&root, "x", None, None, &BTreeMap::new(), &cancelled, 1).is_err());
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn mode_dispatch_regex_structural_and_capabilities() {
    let root = temp("modes");
    fs::write(root.join("src/deploy.sh"), "curl -s https://x.test\n").unwrap();
    fs::write(root.join("src/a.rs"), "fn alpha_test() {}\n").unwrap();
    let cancel = AtomicBool::new(false);
    let empty = BTreeMap::new();
    // Regex opt-in works; invalid pattern is a named error.
    let re = search_at(
        &root,
        r"fn\s+\w+_test",
        Some("regex"),
        None,
        &empty,
        &cancel,
        1,
    )
    .unwrap();
    assert_eq!(re.matches.len(), 1);
    let caps = re
        .capabilities
        .clone()
        .expect("advertisement rides payload");
    assert_eq!(caps.regex, Some(true));
    assert_eq!(caps.structural_grammar.as_deref(), Some("bash"));
    assert_eq!(caps.bm25, Some(true), "RP-U19 experiment passed");
    assert_eq!(caps.lsp, None, "no server routed ⇒ no lsp claim");
    let bad = search_at(&root, "[", Some("regex"), None, &empty, &cancel, 1).unwrap_err();
    assert!(bad.contains("invalid regex pattern"), "{bad}");
    // Structural: pinned bash grammar only.
    let st = search_at(
        &root,
        "curl $URL",
        Some("structural"),
        None,
        &empty,
        &cancel,
        2,
    )
    .unwrap();
    assert_eq!(st.matches.len(), 1);
    assert_eq!(st.matches[0].path, "src/deploy.sh");
    // BM25 through the stateless entry is a named refusal.
    let bm = search_at(&root, "curl", Some("bm25"), None, &empty, &cancel, 3).unwrap_err();
    assert!(bm.contains("ranked index"), "{bm}");
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn ranked_search_at_builds_local_index_outside_root() {
    let root = temp("ranked");
    fs::write(root.join("src/a.txt"), "balancer parser tokens here\n").unwrap();
    let index_dir = temp("ranked-idx");
    let index_path = index_dir.join(redchats_code_search::INDEX_FILE_NAME);
    let cancel = AtomicBool::new(false);
    let out = ranked_search_at(
        &root,
        "balancer parser",
        None,
        &BTreeMap::new(),
        &cancel,
        4,
        &index_path,
    )
    .unwrap();
    assert_eq!(out.matches.len(), 1);
    assert_eq!(out.matches[0].path, "src/a.txt");
    assert!(
        index_path.exists(),
        "derived cache written at the app-data-shaped path"
    );
    let _ = fs::remove_dir_all(&root);
    let _ = fs::remove_dir_all(&index_dir);
}
