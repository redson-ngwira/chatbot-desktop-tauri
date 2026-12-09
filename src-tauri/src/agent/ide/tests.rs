// Unit tests for `super`: injected-PATH detection order only (never
// the host machine's installed editors) plus target validation.
use super::*;
use std::sync::atomic::{AtomicU64, Ordering};

fn temp_dir(tag: &str) -> PathBuf {
    static N: AtomicU64 = AtomicU64::new(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-agent-ide-{tag}-{}-{}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("mkdir");
    dir
}

/// Create a fake executable named `name` in `dir`.
fn fake_editor(dir: &Path, name: &str) -> PathBuf {
    let path = dir.join(name);
    std::fs::write(&path, "#!/bin/sh\nexit 0\n").expect("write fake editor");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut perms = std::fs::metadata(&path).expect("stat").permissions();
        perms.set_mode(0o755);
        std::fs::set_permissions(&path, perms).expect("chmod");
    }
    path
}

#[test]
fn env_override_wins_trimmed_and_verbatim() {
    let dir = temp_dir("env");
    fake_editor(&dir, "cursor");
    // Bare name kept verbatim (OS resolves at spawn); blank falls through.
    assert_eq!(
        detect_editor_in(Some("  myeditor  "), std::slice::from_ref(&dir)).unwrap(),
        EditorLaunch::Program("myeditor".to_owned())
    );
    assert_eq!(
        detect_editor_in(Some("   "), std::slice::from_ref(&dir)).unwrap(),
        EditorLaunch::Program(dir.join("cursor").to_string_lossy().into_owned())
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn path_like_env_override_must_resolve() {
    let dir = temp_dir("envpath");
    let good = fake_editor(&dir, "myed");
    let good_str = good.to_string_lossy().into_owned();
    assert_eq!(
        detect_editor_in(Some(&good_str), &[]).unwrap(),
        EditorLaunch::Program(good_str.clone())
    );
    let missing = dir.join("nope-editor");
    let err = detect_editor_in(Some(missing.to_str().unwrap()), &[]).unwrap_err();
    assert!(err.contains("not an executable file"), "{err}");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn candidate_order_cursor_then_code_then_codium() {
    let dir = temp_dir("order");
    fake_editor(&dir, "codium");
    fake_editor(&dir, "code");
    fake_editor(&dir, "cursor");
    let dirs = vec![dir.clone()];
    assert_eq!(
        detect_editor_in(None, &dirs).unwrap(),
        EditorLaunch::Program(dir.join("cursor").to_string_lossy().into_owned())
    );
    std::fs::remove_file(dir.join("cursor")).expect("rm cursor");
    assert_eq!(
        detect_editor_in(None, &dirs).unwrap(),
        EditorLaunch::Program(dir.join("code").to_string_lossy().into_owned())
    );
    std::fs::remove_file(dir.join("code")).expect("rm code");
    assert_eq!(
        detect_editor_in(None, &dirs).unwrap(),
        EditorLaunch::Program(dir.join("codium").to_string_lossy().into_owned())
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn no_editor_falls_back_to_platform_opener() {
    let dir = temp_dir("opener");
    let launch = detect_editor_in(None, std::slice::from_ref(&dir)).unwrap();
    assert!(matches!(launch, EditorLaunch::Opener(_)), "{launch:?}");
    let expected = if cfg!(target_os = "windows") {
        "cmd"
    } else if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    assert_eq!(launch.display_name(), expected);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn validate_target_accepts_file_and_dir_refuses_missing() {
    let dir = temp_dir("target");
    let file = dir.join("a.txt");
    std::fs::write(&file, "hello").expect("write");
    assert!(validate_target(&file).unwrap().is_file());
    assert!(validate_target(&dir).unwrap().is_dir());
    assert!(validate_target(&dir.join("missing.txt")).is_err());
    assert!(validate_target(Path::new("")).is_err());
    let _ = std::fs::remove_dir_all(&dir);
}
