
use super::*;

#[test]
fn new_requires_an_existing_directory_root() {
    let missing = temp_root("missing-root-parent").join("does-not-exist");
    match ToolHandlers::new(missing.clone()) {
        Err(ToolError::NotFound { path }) => {
            assert_eq!(path, missing.display().to_string());
        }
        other => panic!("expected NotFound, got {other:?}"),
    }

    let root = temp_root("file-root");
    let file = root.join("a-file.txt");
    std::fs::write(&file, "x").expect("write file");
    assert!(matches!(
        ToolHandlers::new(file),
        Err(ToolError::NotFound { .. })
    ));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn root_is_canonicalized() {
    let root = temp_root("canonical-root");
    let handlers = ToolHandlers::new(root.clone()).expect("handlers");
    assert_eq!(
        handlers.root(),
        std::fs::canonicalize(&root).unwrap().as_path()
    );
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn new_defaults_to_direct_execution_no_sandbox_policy() {
    let root = temp_root("sandbox-default");
    let handlers = ToolHandlers::new(root.clone()).expect("handlers");
    assert_eq!(handlers.sandbox_policy(), None);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn with_sandbox_policy_attaches_the_policy() {
    let root = temp_root("sandbox-with-policy");
    let policy = SandboxPolicy {
        network: NetworkAccess::Denied,
        writable: vec![root.clone()],
        read_only: Vec::new(),
        home: None,
    };
    let handlers = ToolHandlers::new(root.clone())
        .expect("handlers")
        .with_sandbox_policy(policy.clone());
    assert_eq!(handlers.sandbox_policy(), Some(&policy));
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn sandboxed_from_config_sandbox_on_denies_network_and_writes_root_plus_extra() {
    let root = temp_root("sandbox-config-on");
    let extra = temp_root("sandbox-config-on-extra");
    let config = AgentConfig {
        sandbox: true,
        ..AgentConfig::default()
    };
    let handlers = ToolHandlers::sandboxed_from_config(
        root.clone(),
        &config,
        std::slice::from_ref(&extra),
    );
    let canonical_root = std::fs::canonicalize(&root).unwrap();
    let canonical_extra = std::fs::canonicalize(&extra).unwrap();
    assert_eq!(
        handlers.sandbox_policy(),
        Some(&SandboxPolicy {
            network: NetworkAccess::Denied,
            writable: vec![canonical_root, canonical_extra],
            read_only: Vec::new(),
            home: None,
        })
    );
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&extra);
}

#[test]
fn sandboxed_from_config_sandbox_off_keeps_direct_default() {
    let root = temp_root("sandbox-config-off");
    let config = AgentConfig {
        sandbox: false,
        ..AgentConfig::default()
    };
    let handlers = ToolHandlers::sandboxed_from_config(root.clone(), &config, &[]);
    assert_eq!(handlers.sandbox_policy(), None);
    // The fallible form agrees and reports a bad root as an error.
    assert!(matches!(
        ToolHandlers::try_sandboxed_from_config(root.join("does-not-exist"), &config, &[]),
        Err(ToolError::NotFound { .. })
    ));
    let _ = std::fs::remove_dir_all(&root);
}
