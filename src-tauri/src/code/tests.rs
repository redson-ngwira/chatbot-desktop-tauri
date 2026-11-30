use super::paths::{atomic_write, id, resolve};
use std::path::Path;

#[test]
fn rejects_escapes_and_private_paths() {
    let root = Path::new("/tmp/redchats-project");
    assert!(resolve(root, "../secret").is_err());
    assert!(resolve(root, "/etc/passwd").is_err());
    assert!(resolve(root, ".ssh/id_rsa").is_err());
    assert!(resolve(root, "node_modules/x.js").is_err());
    assert!(resolve(root, "src/main.rs").is_ok());
}

#[test]
fn atomic_write_replaces_file() {
    let directory = std::env::temp_dir().join(format!("redchats-code-{}", id()));
    std::fs::create_dir_all(&directory).unwrap();
    let path = directory.join("note.txt");
    atomic_write(&path, b"first").unwrap();
    atomic_write(&path, b"second").unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), b"second");
    std::fs::remove_dir_all(&directory).unwrap();
}
