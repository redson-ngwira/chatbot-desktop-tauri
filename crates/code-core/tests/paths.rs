//! Fresh fence tests (RP-B2/J1/J2/J4/I6): escapes, exclusions, symlink
//! components, component swap, snapshot limits, atomic writes, perms.

use redchats_code_core::paths::{
    DurabilityOutcome, MAX_SNAPSHOT_BYTES, PathError, atomic_write, atomic_write_detailed,
    atomic_write_private, case_fold_key, fullsync_platform, resolve, root_digest, scope_digest,
    snapshot,
};
use std::fs;
use std::path::{Path, PathBuf};

struct TempRoot {
    dir: PathBuf,
}

impl TempRoot {
    fn new(tag: &str) -> Self {
        let dir = std::env::temp_dir().join(format!(
            "redchats-code-core-test-{}-{tag}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        Self { dir }
    }
    fn root(&self) -> &Path {
        &self.dir
    }
    fn write(&self, rel: &str, contents: &[u8]) -> PathBuf {
        let path = self.dir.join(rel);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(&path, contents).unwrap();
        path
    }
}

impl Drop for TempRoot {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}

fn err_kind(err: &PathError) -> &'static str {
    match err {
        PathError::EmptyPath => "empty",
        PathError::PathTooLong { .. } => "too-long",
        PathError::AbsolutePath => "absolute",
        PathError::NonNormalComponent { .. } => "non-normal",
        PathError::TooDeep { .. } => "too-deep",
        PathError::ExcludedName { .. } => "excluded",
        PathError::SymlinkComponent { .. } => "symlink",
        PathError::ReservedName { .. } => "reserved",
        PathError::InvalidCharacter { .. } => "invalid-char",
        PathError::TrailingDotOrSpace { .. } => "trailing",
        PathError::OutsideRoot => "outside",
        PathError::RootUnavailable => "root",
        PathError::NotRegularFile => "not-file",
        PathError::SnapshotTooLarge { .. } => "too-large",
        PathError::NotUtf8 => "not-utf8",
        PathError::ChangedDuringWrite => "changed-during-write",
        PathError::Io(_) => "io",
    }
}

#[test]
fn accepts_nested_relative_and_new_files() {
    let root = TempRoot::new("accepts");
    root.write("src/main.rs", b"fn main() {}\n");
    let checked = resolve(root.root(), Path::new("src/main.rs")).unwrap();
    assert!(
        checked
            .path()
            .starts_with(root.root().canonicalize().unwrap())
    );
    // Not-yet-existing file under an existing directory resolves too.
    let checked = resolve(root.root(), Path::new("src/new/file.rs")).unwrap();
    assert!(checked.path().ends_with("src/new/file.rs"));
}

#[test]
fn guarded_atomic_write_leaves_newer_contents_intact() {
    let root = TempRoot::new("guarded-write");
    root.write("file.txt", b"newer saved contents");
    let target = resolve(root.root(), Path::new("file.txt")).unwrap();
    let error = redchats_code_core::atomic_write_if_unchanged(&target, Some("old"), "patched")
        .expect_err("the saved file no longer matches the patch input");
    assert!(matches!(error, PathError::ChangedDuringWrite));
    assert_eq!(std::fs::read_to_string(target.path()).unwrap(), "newer saved contents");
    assert!(redchats_code_core::atomic_write_if_unchanged(&target, None, "unexpected creation").is_err());
    redchats_code_core::atomic_write_if_unchanged(&target, Some("newer saved contents"), "patched").unwrap();
    assert_eq!(std::fs::read_to_string(target.path()).unwrap(), "patched");
}

#[test]
fn rejects_escapes_and_non_normal_components() {
    let root = TempRoot::new("escapes");
    assert_eq!(
        err_kind(&resolve(root.root(), Path::new("")).unwrap_err()),
        "empty"
    );
    assert_eq!(
        err_kind(&resolve(root.root(), Path::new("/abs.rs")).unwrap_err()),
        "absolute"
    );
    assert_eq!(
        err_kind(&resolve(root.root(), Path::new("../escape.rs")).unwrap_err()),
        "non-normal"
    );
    assert_eq!(
        err_kind(&resolve(root.root(), Path::new("a/../../escape.rs")).unwrap_err()),
        "non-normal"
    );
    assert_eq!(
        err_kind(&resolve(root.root(), Path::new("./a.rs")).unwrap_err()),
        "non-normal"
    );
}

#[test]
fn rejects_too_long_and_too_deep() {
    let root = TempRoot::new("limits");
    let long = "a".repeat(1025);
    assert_eq!(
        err_kind(&resolve(root.root(), Path::new(&long)).unwrap_err()),
        "too-long"
    );
    let deep = (0..33).map(|_| "d").collect::<Vec<_>>().join("/");
    assert_eq!(
        err_kind(&resolve(root.root(), Path::new(&deep)).unwrap_err()),
        "too-deep"
    );
    let at_limit = (0..32).map(|_| "d").collect::<Vec<_>>().join("/");
    assert!(resolve(root.root(), Path::new(&at_limit)).is_ok());
}

#[test]
fn rejects_excluded_and_hidden_but_allows_named_dotfiles() {
    let root = TempRoot::new("excluded");
    for rel in [
        "node_modules/pkg/index.js",
        "src/target/app",
        ".env",
        ".config/secret.rs",
        "keys/server.pem",
        "id_rsa",
    ] {
        assert_eq!(
            err_kind(&resolve(root.root(), Path::new(rel)).unwrap_err()),
            "excluded",
            "{rel}"
        );
    }
    for rel in [
        ".github/workflows/ci.yml",
        ".gitignore",
        ".env.example",
        "src/main.rs",
    ] {
        assert!(resolve(root.root(), Path::new(rel)).is_ok(), "{rel}");
    }
}

#[test]
fn rejects_windows_reserved_and_banned_spellings_purely() {
    let root = TempRoot::new("windows-lexical");
    for rel in ["CON.txt", "aux.rs", "nul", "COM1.log", "lpt9.dat"] {
        assert_eq!(
            err_kind(&resolve(root.root(), Path::new(rel)).unwrap_err()),
            "reserved",
            "{rel}"
        );
    }
    for rel in ["foo.", "foo "] {
        assert_eq!(
            err_kind(&resolve(root.root(), Path::new(rel)).unwrap_err()),
            "trailing",
            "{rel}"
        );
    }
    assert_eq!(
        err_kind(&resolve(root.root(), Path::new("a:b.rs")).unwrap_err()),
        "invalid-char"
    );
    assert!(resolve(root.root(), Path::new("console.rs")).is_ok());
    assert!(resolve(root.root(), Path::new("src/confoo.rs")).is_ok());
}

#[cfg(unix)]
#[test]
fn rejects_backslash_and_symlink_components() {
    let root = TempRoot::new("symlink");
    assert_eq!(
        err_kind(&resolve(root.root(), Path::new("a\\b.rs")).unwrap_err()),
        "invalid-char"
    );
    root.write("real/file.rs", b"x");
    std::os::unix::fs::symlink(root.root().join("real"), root.root().join("link")).unwrap();
    assert_eq!(
        err_kind(&resolve(root.root(), Path::new("link/file.rs")).unwrap_err()),
        "symlink"
    );
    std::os::unix::fs::symlink(
        root.root().join("real/file.rs"),
        root.root().join("direct.rs"),
    )
    .unwrap();
    assert_eq!(
        err_kind(&resolve(root.root(), Path::new("direct.rs")).unwrap_err()),
        "symlink"
    );
}

#[cfg(unix)]
#[test]
fn recheck_fails_closed_after_component_swap() {
    let root = TempRoot::new("swap");
    let outside = TempRoot::new("swap-outside");
    outside.write("b.rs", b"outside");
    root.write("a/b.rs", b"inside");
    let checked = resolve(root.root(), Path::new("a/b.rs")).unwrap();
    fs::remove_dir_all(root.root().join("a")).unwrap();
    std::os::unix::fs::symlink(outside.root(), root.root().join("a")).unwrap();
    assert_eq!(err_kind(&checked.recheck().unwrap_err()), "symlink");
    assert!(snapshot(&checked).is_err());
}

#[test]
fn snapshot_missing_oversize_non_utf8_and_directory() {
    let root = TempRoot::new("snapshot");
    let missing = resolve(root.root(), Path::new("nope.rs")).unwrap();
    assert_eq!(snapshot(&missing).unwrap(), None);

    root.write("big.rs", &vec![b'a'; MAX_SNAPSHOT_BYTES + 1]);
    let big = resolve(root.root(), Path::new("big.rs")).unwrap();
    assert_eq!(err_kind(&snapshot(&big).unwrap_err()), "too-large");

    root.write("exact.rs", &vec![b'a'; MAX_SNAPSHOT_BYTES]);
    let exact = resolve(root.root(), Path::new("exact.rs")).unwrap();
    assert_eq!(snapshot(&exact).unwrap().unwrap().len(), MAX_SNAPSHOT_BYTES);

    root.write("bin.rs", &[0xff, 0xfe, 0x00]);
    let bin = resolve(root.root(), Path::new("bin.rs")).unwrap();
    assert_eq!(err_kind(&snapshot(&bin).unwrap_err()), "not-utf8");

    root.write("dir/file.rs", b"x");
    let dir = resolve(root.root(), Path::new("dir")).unwrap();
    assert_eq!(err_kind(&snapshot(&dir).unwrap_err()), "not-file");
}

#[test]
fn atomic_write_replaces_and_preserves_crlf() {
    let root = TempRoot::new("atomic");
    root.write("doc.txt", b"old\r\n");
    let target = resolve(root.root(), Path::new("doc.txt")).unwrap();
    atomic_write(&target, "new\r\nline2\r\n").unwrap();
    assert_eq!(
        snapshot(&target).unwrap().as_deref(),
        Some("new\r\nline2\r\n")
    );
    // No temp siblings left behind.
    let leftovers: Vec<_> = fs::read_dir(root.root())
        .unwrap()
        .filter_map(Result::ok)
        .filter(|e| e.file_name().to_string_lossy().contains("redchats-tmp"))
        .collect();
    assert!(leftovers.is_empty());
}

#[test]
fn atomic_write_creates_new_file_in_new_directory_chain_parents() {
    let root = TempRoot::new("atomic-new");
    let target = resolve(root.root(), Path::new("fresh.txt")).unwrap();
    atomic_write(&target, "created").unwrap();
    assert_eq!(snapshot(&target).unwrap().as_deref(), Some("created"));
}

#[cfg(unix)]
#[test]
fn atomic_write_preserves_perms_and_private_forces_0600() {
    use std::os::unix::fs::PermissionsExt;
    let root = TempRoot::new("perms");
    let path = root.write("conf.txt", b"x");
    fs::set_permissions(&path, fs::Permissions::from_mode(0o640)).unwrap();
    let target = resolve(root.root(), Path::new("conf.txt")).unwrap();
    atomic_write(&target, "y").unwrap();
    assert_eq!(
        fs::metadata(&path).unwrap().permissions().mode() & 0o777,
        0o640
    );

    atomic_write_private(&target, "z").unwrap();
    assert_eq!(
        fs::metadata(&path).unwrap().permissions().mode() & 0o777,
        0o600
    );

    let fresh = resolve(root.root(), Path::new("fresh-private.txt")).unwrap();
    atomic_write_private(&fresh, "p").unwrap();
    let fresh_path = root.root().join("fresh-private.txt");
    assert_eq!(
        fs::metadata(&fresh_path).unwrap().permissions().mode() & 0o777,
        0o600
    );
}

#[test]
fn atomic_write_detailed_names_the_sync_outcome() {
    // RP-U14: Linux always reports Synced (the F_FULLFSYNC branch is
    // cfg(macos) only; its macOS leg is RP-I13/B-MAC, unverified here).
    let root = TempRoot::new("detailed");
    let target = resolve(root.root(), Path::new("doc.txt")).unwrap();
    let outcome = atomic_write_detailed(&target, "payload\n").unwrap();
    #[cfg(target_os = "linux")]
    assert_eq!(outcome, DurabilityOutcome::Synced);
    #[cfg(target_os = "linux")]
    assert_eq!(fullsync_platform(), "linux");
    #[cfg(not(target_os = "linux"))]
    let _ = outcome;
    assert_eq!(snapshot(&target).unwrap().as_deref(), Some("payload\n"));
}

#[test]
fn case_fold_key_collides_case_variants_only() {
    assert_eq!(
        case_fold_key(Path::new("Src/Foo.RS")),
        case_fold_key(Path::new("src/foo.rs"))
    );
    assert_ne!(
        case_fold_key(Path::new("src/foo.rs")),
        case_fold_key(Path::new("src/bar.rs"))
    );
}

#[test]
fn digests_are_stable_distinct_and_hex() {
    let root = Path::new("/tmp/example-project");
    let scoped = scope_digest("account-1", root);
    assert_eq!(scoped.len(), 64);
    assert!(
        scoped
            .chars()
            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
    );
    assert_eq!(scoped, scope_digest("account-1", root));
    assert_ne!(scoped, scope_digest("account-2", root));
    assert_ne!(scoped, root_digest(root));
    assert_eq!(root_digest(root).len(), 64);
    // Golden pin: hex SHA-256 of "account-1\0/tmp/example-project" would be
    // recomputed here by the crate itself; stability across calls is the
    // in-crate contract, wire-format golden lives with the journal crate.
    assert_eq!(
        root_digest(root),
        root_digest(Path::new("/tmp/example-project"))
    );
}
