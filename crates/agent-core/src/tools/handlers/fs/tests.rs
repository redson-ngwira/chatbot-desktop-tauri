
use super::*;
use crate::tools::handlers::temp_root;

fn handlers_with_file(tag: &str, rel: &str, content: &str) -> (ToolHandlers, PathBuf) {
    let root = temp_root(tag);
    let file = root.join(rel);
    if let Some(parent) = file.parent() {
        std::fs::create_dir_all(parent).expect("create parent");
    }
    std::fs::write(&file, content).expect("write fixture");
    let handlers = ToolHandlers::new(root.clone()).expect("handlers");
    (handlers, root)
}

#[test]
fn read_file_whole_and_ranged() {
    let (handlers, root) = handlers_with_file("read", "a/b.txt", "one\ntwo\nthree\n");
    assert_eq!(
        handlers.read_file("a/b.txt", None, None).unwrap(),
        "one\ntwo\nthree"
    );
    assert_eq!(
        handlers.read_file("a/b.txt", Some(2), Some(3)).unwrap(),
        "two\nthree"
    );
    assert_eq!(
        handlers.read_file("a/b.txt", Some(2), None).unwrap(),
        "two\nthree"
    );
    assert_eq!(handlers.read_file("a/b.txt", None, Some(1)).unwrap(), "one");
    // End clamped to the last line; start 0 clamped up to 1.
    assert_eq!(
        handlers.read_file("a/b.txt", Some(0), Some(99)).unwrap(),
        "one\ntwo\nthree"
    );
    // One past EOF yields an empty slice.
    assert_eq!(handlers.read_file("a/b.txt", Some(4), None).unwrap(), "");
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn read_file_invalid_ranges_are_invalid_args() {
    let (handlers, root) = handlers_with_file("read-ranges", "f.txt", "one\ntwo\n");
    assert!(matches!(
        handlers.read_file("f.txt", Some(2), Some(1)),
        Err(ToolError::InvalidArgs { .. })
    ));
    assert!(matches!(
        handlers.read_file("f.txt", Some(4), None),
        Err(ToolError::InvalidArgs { .. })
    ));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn read_file_missing_is_not_found_and_too_large_is_typed() {
    let (handlers, root) = handlers_with_file("read-errors", "small.txt", "x\n");
    assert!(matches!(
        handlers.read_file("missing.txt", None, None),
        Err(ToolError::NotFound { .. })
    ));
    let big = "x".repeat((MAX_READ_BYTES + 1) as usize);
    handlers.write_file("big.txt", &big).unwrap();
    assert!(matches!(
        handlers.read_file("big.txt", None, None),
        Err(ToolError::TooLarge { limit, .. }) if limit == MAX_READ_BYTES
    ));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn outside_root_is_rejected_for_read_write_and_edit() {
    let (handlers, root) = handlers_with_file("outside", "inside.txt", "data\n");
    for target in ["../outside.txt", "../../etc/passwd"] {
        assert!(
            matches!(
                handlers.read_file(target, None, None),
                Err(ToolError::OutsideRoot { .. })
            ),
            "read {target}"
        );
        assert!(
            matches!(
                handlers.write_file(target, "nope"),
                Err(ToolError::OutsideRoot { .. })
            ),
            "write {target}"
        );
        assert!(
            matches!(
                handlers.edit_file(target, "a", "b"),
                Err(ToolError::OutsideRoot { .. })
            ),
            "edit {target}"
        );
    }
    // Nothing was written outside the root.
    assert!(!root.parent().unwrap().join("outside.txt").exists());
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn write_file_creates_parents_and_overwrites() {
    let root = temp_root("write");
    let handlers = ToolHandlers::new(root.clone()).unwrap();
    handlers
        .write_file("deep/nested/file.txt", "hello")
        .unwrap();
    assert_eq!(
        std::fs::read_to_string(root.join("deep/nested/file.txt")).unwrap(),
        "hello"
    );
    handlers
        .write_file("deep/nested/file.txt", "again")
        .unwrap();
    assert_eq!(
        handlers
            .read_file("deep/nested/file.txt", None, None)
            .unwrap(),
        "again"
    );
    assert!(matches!(
        handlers.write_file("", "x"),
        Err(ToolError::InvalidArgs { .. })
    ));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn edit_file_replaces_exactly_once() {
    let (handlers, root) = handlers_with_file("edit", "code.rs", "let a = 1;\nlet b = 2;\n");
    handlers
        .edit_file("code.rs", "let a = 1;", "let a = 10;")
        .unwrap();
    assert_eq!(
        std::fs::read_to_string(root.join("code.rs")).unwrap(),
        "let a = 10;\nlet b = 2;\n"
    );
    // Absent find text and duplicated find text both fail and
    // leave the file untouched.
    assert!(matches!(
        handlers.edit_file("code.rs", "nope", "x"),
        Err(ToolError::InvalidArgs { .. })
    ));
    handlers.write_file("dup.txt", "same\nsame\n").unwrap();
    assert!(matches!(
        handlers.edit_file("dup.txt", "same", "other"),
        Err(ToolError::InvalidArgs { .. })
    ));
    assert_eq!(
        std::fs::read_to_string(root.join("dup.txt")).unwrap(),
        "same\nsame\n"
    );
    assert!(matches!(
        handlers.edit_file("missing.rs", "a", "b"),
        Err(ToolError::NotFound { .. })
    ));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn recorded_writes_keep_the_committed_pair_and_skip_noops() {
    let root = temp_root("recorded-writes");
    let handlers = ToolHandlers::new(root.clone()).unwrap();
    let created = handlers.write_file_recorded("code.rs", "one".to_owned()).unwrap().unwrap();
    assert_eq!(created.path, Path::new("code.rs"));
    assert_eq!(created.before, None);
    assert_eq!(created.after, "one");
    assert!(handlers.write_file_recorded("code.rs", "one".to_owned()).unwrap().is_none());
    let edited = handlers.edit_file_recorded("code.rs", "one", "two").unwrap().unwrap();
    std::fs::write(root.join("code.rs"), "independent write").unwrap();
    assert_eq!(edited.before.as_deref(), Some("one"));
    assert_eq!(edited.after, "two");
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn edit_file_accepts_model_line_endings_for_crlf_sources() {
    let (handlers, root) = handlers_with_file("edit-crlf", "code.rs", "one\r\ntwo\r\nthree\r\n");
    handlers.edit_file("code.rs", "one\ntwo", "edited\nsecond").unwrap();
    assert_eq!(
        std::fs::read_to_string(root.join("code.rs")).unwrap(),
        "edited\r\nsecond\r\nthree\r\n"
    );
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn grep_tool_finds_substring_matches_capped() {
    let (handlers, root) =
        handlers_with_file("grep", "src/main.rs", "fn needle() {}\nfn other() {}\n");
    handlers
        .write_file("src/lib.rs", "let x = needle;\n")
        .unwrap();
    let matches = handlers.grep_tool("needle").unwrap();
    assert_eq!(matches.len(), 2);
    assert_eq!(matches[0].path, PathBuf::from("src/lib.rs"));
    assert_eq!(matches[0].line_no, 1);
    assert_eq!(matches[0].line, "let x = needle;");
    assert_eq!(matches[1].path, PathBuf::from("src/main.rs"));
    assert!(handlers.grep_tool("absent-text").unwrap().is_empty());
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn glob_tool_lists_by_name_substring() {
    let (handlers, root) = handlers_with_file("glob", "src/main.rs", "");
    handlers.write_file("src/lib.rs", "").unwrap();
    handlers.write_file("notes.txt", "").unwrap();
    let rs = handlers.glob_tool(".rs").unwrap();
    assert_eq!(
        rs,
        vec![PathBuf::from("src/lib.rs"), PathBuf::from("src/main.rs")]
    );
    assert_eq!(
        handlers.glob_tool("notes").unwrap(),
        vec![PathBuf::from("notes.txt")]
    );
    assert_eq!(handlers.glob_tool("").unwrap().len(), 3);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn recorded_writes_refuse_binary_input_and_ambiguous_edits() {
    let (handlers, root) = handlers_with_file("recorded-binary", "data.bin", "old");
    std::fs::write(root.join("data.bin"), [0xff, 0x00]).unwrap();
    assert!(handlers.write_file_recorded("data.bin", "replace".into()).is_err());
    assert_eq!(std::fs::read(root.join("data.bin")).unwrap(), [0xff, 0x00]);
    assert!(handlers.write_file_recorded("nested/file", "bad\0value".into()).is_err());
    assert!(!root.join("nested").exists());
    handlers.write_file("letter.txt", "λλλ").unwrap();
    assert!(handlers.edit_file_recorded("letter.txt", "λλ", "x").is_err());
    assert_eq!(std::fs::read_to_string(root.join("letter.txt")).unwrap(), "λλλ");
    let _ = std::fs::remove_dir_all(&root);
}
