use super::*;

fn temp_dir(test: &str) -> PathBuf {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-thread-store-{test}-{}-{nanos}",
        std::process::id()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn sample_file() -> ThreadStoreFile {
    let mut thread = ThreadRecord::new("s1", "General chat", "now");
    thread.status = Some("done".to_owned());
    thread.pinned = true;
    thread.root = Some("/work/nsx".to_owned());
    thread.messages = vec![
        MessageRecord::User {
            mode: None,
            id: "m1".into(),
            text: "hi".into(),
        },
        MessageRecord::Assistant {
            id: "m2".into(),
            text: "hello".into(),
            thought_label: Some("Thought briefly".into()),
            thought_body: None,
            worked_label: None,
        },
        MessageRecord::Tool {
            id: "m3".into(),
            verb: "Ran".into(),
            target: "cargo test".into(),
            stat: None,
            detail: None,
            call_id: Some("call-9-1".into()),
            name: Some("edit_file".into()),
            args_json: Some(r#"{"path":"src/main.rs"}"#.into()),
            files: Some(vec!["src/main.rs".into()]),
            diff: Some(vec![DiffLineRecord {
                kind: DiffLineKind::Add,
                text: "+fn main() {}".into(),
                old_no: None,
                new_no: Some(1),
            }]),
        },
        MessageRecord::Plan {
            id: "m4".into(),
            title: "Plan".into(),
            summary: "steps".into(),
        },
        MessageRecord::FilesChanged {
            id: "m5".into(),
            files: vec![ChangedFileRecord {
                path: "a.py".into(),
                stat: Some("+1".into()),
            }],
        },
        MessageRecord::CanvasArtifact {
            id: "m6".into(),
            title: "Canvas".into(),
            file: "canvas.html".into(),
        },
        MessageRecord::BrowserArtifact {
            id: "m7".into(),
            title: "Docs".into(),
            url: "https://example.com".into(),
        },
    ];
    ThreadStoreFile {
        version: STORE_VERSION,
        threads: vec![thread],
    }
}

#[test]
fn missing_file_loads_as_empty_store() {
    let dir = temp_dir("missing");
    let loaded = load(&dir.join("threads.json")).unwrap();
    assert_eq!(loaded, ThreadStoreFile::new());
    assert_eq!(loaded.version, STORE_VERSION);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn save_load_roundtrip_preserves_records_and_shape() {
    let dir = temp_dir("roundtrip");
    let path = dir.join("threads.json");
    let file = sample_file();
    save(&path, &file).unwrap();

    let raw = std::fs::read_to_string(&path).unwrap();
    assert!(raw.contains("\"updatedLabel\": \"now\""), "{raw}");
    assert!(raw.contains("\"root\": \"/work/nsx\""), "{raw}");
    assert!(raw.contains("\"kind\": \"files-changed\""), "{raw}");
    assert!(raw.contains("\"kind\": \"canvas-artifact\""), "{raw}");
    assert!(raw.contains("\"kind\": \"browser-artifact\""), "{raw}");
    assert!(raw.contains("\"thoughtLabel\""), "{raw}");
    assert!(
        !raw.contains("\"unread\""),
        "false flags are skipped: {raw}"
    );
    assert_eq!(
        MessageRecord::User {
            mode: None,
            id: "x".into(),
            text: "y".into()
        }
        .id(),
        "x"
    );

    assert_eq!(load(&path).unwrap(), file);
    // The temporary sibling was renamed away; only the store remains.
    let entries: Vec<_> = std::fs::read_dir(&dir).unwrap().collect();
    assert_eq!(entries.len(), 1, "{entries:?}");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn save_creates_parent_directories() {
    let dir = temp_dir("nested");
    let path = dir.join("deep").join("nested").join("threads.json");
    let file = sample_file();
    save(&path, &file).unwrap();
    assert_eq!(load(&path).unwrap(), file);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn load_rejects_unsupported_version_and_bad_json() {
    let dir = temp_dir("bad");
    let versioned = dir.join("v99.json");
    std::fs::write(&versioned, r#"{"version": 99, "threads": []}"#).unwrap();
    match load(&versioned) {
        Err(ThreadStoreError::UnsupportedVersion { found, supported }) => {
            assert_eq!(found, 99);
            assert_eq!(supported, STORE_VERSION);
        }
        other => panic!("expected UnsupportedVersion, got {other:?}"),
    }

    let broken = dir.join("broken.json");
    std::fs::write(&broken, "not json").unwrap();
    assert!(matches!(load(&broken), Err(ThreadStoreError::Parse { .. })));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn summary_drops_messages_and_defaults_fill_missing_fields() {
    let file = sample_file();
    let summary = file.threads[0].summary();
    assert_eq!(summary.id, "s1");
    assert_eq!(summary.status.as_deref(), Some("done"));
    assert!(summary.pinned);
    assert!(!summary.unread);
    assert_eq!(summary.root.as_deref(), Some("/work/nsx"));
    assert_eq!(SessionSummary::from(&file.threads[0]), summary);

    // Older/hand-written JSON without the optional fields still loads.
    let minimal: ThreadRecord =
        serde_json::from_str(r#"{"id":"s2","title":"Old","updatedLabel":"2h"}"#).unwrap();
    assert_eq!(minimal.status, None);
    assert!(!minimal.unread && !minimal.pinned);
    assert_eq!(minimal.root, None);
    assert!(minimal.messages.is_empty());
    // A summary parsed from pre-root JSON is rootless too.
    let minimal_summary: SessionSummary =
        serde_json::from_str(r#"{"id":"s3","title":"Old","updatedLabel":"2h"}"#).unwrap();
    assert_eq!(minimal_summary.root, None);
}

#[test]
fn tool_call_fields_roundtrip_and_legacy_rows_load_without_them() {
    let dir = temp_dir("tool-call-fields");
    let path = dir.join("threads.json");
    save(&path, &sample_file()).unwrap();
    let raw = std::fs::read_to_string(&path).unwrap();
    assert!(raw.contains("\"callId\": \"call-9-1\""), "{raw}");
    assert!(raw.contains("\"argsJson\""), "{raw}");
    assert_eq!(load(&path).unwrap(), sample_file());
    // A store written before tool rows carried call identity loads as None.
    std::fs::write(
        &path,
        r#"{"version": 1, "threads": [{"id": "s1", "title": "Old", "updatedLabel": "1h", "messages": [{"id": "m1", "kind": "tool", "verb": "Read", "target": "a.rs"}]}]}"#,
    )
    .unwrap();
    let loaded = load(&path).unwrap();
    match &loaded.threads[0].messages[0] {
        MessageRecord::Tool {
            call_id,
            name,
            args_json,
            ..
        } => {
            assert_eq!(
                (call_id.as_deref(), name.as_deref(), args_json.as_deref()),
                (None, None, None)
            );
        }
        other => panic!("expected tool record, got {other:?}"),
    }
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn old_store_without_root_field_loads() {
    // A threads.json written before sessions carried a root: no
    // `root` key anywhere. It must load (rootless), not error.
    let dir = temp_dir("legacy-root");
    let path = dir.join("threads.json");
    std::fs::write(
        &path,
        r#"{"version": 1, "threads": [{"id": "s1", "title": "Old chat", "updatedLabel": "3h", "messages": [{"id": "m1", "kind": "user", "text": "hi"}]}]}"#,
    )
    .unwrap();
    let loaded = load(&path).unwrap();
    assert_eq!(loaded.threads.len(), 1);
    assert_eq!(loaded.threads[0].root, None);
    assert_eq!(loaded.threads[0].summary().root, None);
    let _ = std::fs::remove_dir_all(&dir);
}
