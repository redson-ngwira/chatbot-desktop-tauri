// Unit tests for `super` (plan store beside the session store).
use super::*;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};

fn temp_store(tag: &str) -> (PathBuf, PathBuf) {
    static N: AtomicU64 = AtomicU64::new(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-agent-plans-{tag}-{}-{}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("mkdir");
    (dir.join("threads.json"), dir)
}

#[test]
fn save_get_round_trip_via_store_path() {
    let (store, dir) = temp_store("roundtrip");
    let state = AgentState::with_store_path(store);
    assert_eq!(get_inner(&state, "s1").unwrap(), None);

    let saved = save_inner(&state, "s1", "Ship it", "# Plan\n- step").unwrap();
    assert_eq!(saved.session_id, "s1");
    assert_eq!(saved.title, "Ship it");
    assert_eq!(saved.markdown, "# Plan\n- step");
    assert!(saved.updated_at.ends_with('Z'), "{}", saved.updated_at);
    assert!(saved.updated_at.contains('T'), "{}", saved.updated_at);

    let got = get_inner(&state, "s1").unwrap().expect("saved plan");
    assert_eq!(got, saved);
    // Exact wire spelling (camelCase per the bridge contract).
    let json = serde_json::to_string(&got).unwrap();
    assert!(json.contains(r#""sessionId":"s1""#), "{json}");
    assert!(json.contains(r#""updatedAt":""#), "{json}");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn save_replaces_existing_plan_for_same_session() {
    let (store, dir) = temp_store("replace");
    let state = AgentState::with_store_path(store);
    save_inner(&state, "s1", "Old", "old body").unwrap();
    save_inner(&state, "s1", "New", "new body").unwrap();
    save_inner(&state, "s2", "Other", "other body").unwrap();

    let got = get_inner(&state, "s1").unwrap().expect("plan");
    assert_eq!(got.title, "New");
    assert_eq!(got.markdown, "new body");
    assert_eq!(
        get_inner(&state, "s2").unwrap().expect("plan").title,
        "Other"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn empty_session_id_and_oversize_are_refused() {
    let (store, dir) = temp_store("refused");
    let state = AgentState::with_store_path(store);
    for bad in ["", "   "] {
        assert!(save_inner(&state, bad, "t", "m").is_err(), "save {bad:?}");
        assert!(get_inner(&state, bad).is_err(), "get {bad:?}");
    }
    let big = "x".repeat(MAX_PLAN_BYTES + 1);
    let err = save_inner(&state, "s1", "t", &big).unwrap_err();
    assert!(err.contains("exceed maximum size"), "{err}");
    assert_eq!(get_inner(&state, "s1").unwrap(), None, "nothing stored");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn reload_after_restart_over_same_store_path() {
    let (store, dir) = temp_store("restart");
    {
        let state = AgentState::with_store_path(store.clone());
        save_inner(&state, "s1", "Durable", "body").unwrap();
    }
    assert!(dir.join("plans.json").exists(), "plans.json beside store");

    let reloaded = AgentState::with_store_path(store);
    let got = get_inner(&reloaded, "s1").unwrap().expect("reloaded plan");
    assert_eq!(got.title, "Durable");
    assert_eq!(got.markdown, "body");
    assert!(!got.updated_at.is_empty());
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn rfc3339_utc_formats_known_epochs() {
    assert_eq!(format_rfc3339_utc(0), "1970-01-01T00:00:00Z");
    assert_eq!(format_rfc3339_utc(1_700_000_000), "2023-11-14T22:13:20Z");
    // Leap day (2000 was a leap year).
    assert_eq!(format_rfc3339_utc(951_782_400), "2000-02-29T00:00:00Z");
}
