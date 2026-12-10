//! Single home of the excluded-name predicate (RP-B3).
//!
//! Component-wise: a path is excluded when *any* component is excluded, so
//! `src/node_modules/x.js` and `node_modules/x.js` are both excluded. This
//! predicate is consumed by [`crate::paths`] here and by the future
//! `code-search` leaf; no second copy may be made.
//!
//! Policy (stated, per eng-05 ignore-semantics): generated/vendored trees,
//! credential-shaped names, and hidden (dot) components are excluded, with
//! three dot names allowed through: `.github`, `.gitignore`, and
//! `.env.example` (a template, not a secret). Navigation components (`.`,
//! `..`) are not excluded by this predicate — the path fence rejects them
//! separately.

use std::ffi::OsStr;
use std::path::Path;

/// Dot components allowed through the hidden-component rule.
const ALLOWED_DOT_NAMES: [&str; 3] = [".github", ".gitignore", ".env.example"];
/// Generated / vendored directory names, matched case-insensitively.
const EXCLUDED_DIR_NAMES: [&str; 6] = [
    "node_modules",
    "target",
    "dist",
    "build",
    "vendor",
    "__pycache__",
];
/// Credential-shaped substrings, matched case-insensitively.
const CREDENTIAL_SUBSTRINGS: [&str; 3] = ["id_rsa", "credentials", "service-account"];
/// Credential-shaped extensions, matched case-insensitively.
const CREDENTIAL_EXTENSIONS: [&str; 3] = [".pem", ".key", ".p12"];

/// True when any component of `path` is excluded.
pub fn is_excluded(path: &Path) -> bool {
    path.components().any(|c| is_excluded_name(c.as_os_str()))
}

/// True when a single component `name` is excluded.
pub fn is_excluded_name(name: &OsStr) -> bool {
    let name = name.to_string_lossy();
    if name.len() > 1
        && name.starts_with('.')
        && name != ".."
        && !ALLOWED_DOT_NAMES.contains(&name.as_ref())
    {
        return true;
    }
    let lower = name.to_lowercase();
    EXCLUDED_DIR_NAMES.contains(&lower.as_str())
        || CREDENTIAL_SUBSTRINGS.iter().any(|s| lower.contains(s))
        || CREDENTIAL_EXTENSIONS.iter().any(|ext| lower.ends_with(ext))
}

#[cfg(test)]
mod tests {
    use super::{is_excluded, is_excluded_name};
    use std::path::{Path, PathBuf};

    #[test]
    fn allowed_dot_names_pass() {
        assert!(!is_excluded(Path::new(".github/workflows/ci.yml")));
        assert!(!is_excluded(Path::new(".gitignore")));
        assert!(!is_excluded(Path::new(".env.example")));
    }

    #[test]
    fn hidden_and_credential_names_are_excluded() {
        assert!(is_excluded(Path::new(".env")));
        assert!(is_excluded(Path::new(".ssh/id_rsa")));
        assert!(is_excluded(Path::new("src/credentials.json")));
        assert!(is_excluded(Path::new("keys/server.pem")));
        assert!(is_excluded(Path::new("keys/server.key")));
    }

    #[test]
    fn generated_trees_are_excluded_componentwise() {
        assert!(is_excluded(Path::new("node_modules/pkg/index.js")));
        assert!(is_excluded(Path::new("src/node_modules/pkg/index.js")));
        assert!(is_excluded(Path::new("target/debug/app")));
        assert!(!is_excluded(Path::new("src/main.rs")));
    }

    #[test]
    fn name_predicate_matches_path_predicate() {
        assert!(is_excluded_name(PathBuf::from("build").as_os_str()));
        assert!(!is_excluded_name(PathBuf::from("main.rs").as_os_str()));
    }
}
