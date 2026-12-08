//! Packaging checks and scaffolding for skill directories.
//!
//! A packaged skill must satisfy three invariants beyond being loadable:
//! the folder name equals the frontmatter `name`, the name matches
//! `^[a-z0-9]+(-[a-z0-9]+)*$` (lowercase, digits, single hyphens between
//! segments), and the description is non-empty.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use crate::loading::{LoadError, SKILL_FILENAME, parse_frontmatter, split_frontmatter};

/// A skill directory that passed [`validate_skill_dir`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidatedSkill {
    /// Frontmatter `name` (equal to the folder name).
    pub name: String,
    /// Frontmatter `description`.
    pub description: String,
    /// Markdown body after the frontmatter block.
    pub body: String,
    /// Path of the `SKILL.md` file.
    pub path: PathBuf,
    /// Skill directory.
    pub dir: PathBuf,
    /// Whether `disable-model-invocation: true` was set.
    pub model_invocation_disabled: bool,
}

/// Errors from packaging validation and scaffolding.
#[derive(Debug, thiserror::Error)]
pub enum PackagingError {
    /// The skill file could not be loaded/parsed at all.
    #[error(transparent)]
    Load(#[from] LoadError),
    /// Filesystem operation failed.
    #[error("failed to {operation} {path}: {source}")]
    Io {
        /// What was being attempted (e.g. "read skill file").
        operation: &'static str,
        /// Path involved.
        path: PathBuf,
        /// Underlying I/O error.
        #[source]
        source: io::Error,
    },
    /// Skill directory has no folder name (e.g. filesystem root).
    #[error("skill directory has no folder name: {path}")]
    MissingFolderName {
        /// Offending path.
        path: PathBuf,
    },
    /// Name does not match `^[a-z0-9]+(-[a-z0-9]+)*$`.
    #[error("invalid skill name `{name}`: must match ^[a-z0-9]+(-[a-z0-9]+)*$")]
    InvalidName {
        /// Offending name.
        name: String,
    },
    /// Description is empty or whitespace-only.
    #[error("skill description is empty for {dir}")]
    EmptyDescription {
        /// Skill directory (or would-be directory for scaffolding).
        dir: PathBuf,
    },
    /// Description cannot be written as a single frontmatter line.
    #[error("invalid skill description: {problem}")]
    InvalidDescription {
        /// Human-readable description of the problem.
        problem: String,
    },
    /// Folder name does not equal the frontmatter `name`.
    #[error("skill folder `{folder}` does not match frontmatter name `{frontmatter}`")]
    NameMismatch {
        /// Actual folder name.
        folder: String,
        /// Frontmatter `name` value.
        frontmatter: String,
    },
    /// Scaffolding target already exists and is left untouched.
    #[error("skill directory already exists: {path}")]
    AlreadyExists {
        /// Existing path that blocked scaffolding.
        path: PathBuf,
    },
}

/// Result alias for packaging operations.
pub type Result<T> = std::result::Result<T, PackagingError>;

/// Hand-checked equivalent of `^[a-z0-9]+(-[a-z0-9]+)*$`.
pub fn is_valid_skill_name(name: &str) -> bool {
    if name.is_empty() || name.starts_with('-') || name.ends_with('-') {
        return false;
    }
    let mut previous_was_hyphen = false;
    for c in name.chars() {
        if c == '-' {
            if previous_was_hyphen {
                return false;
            }
            previous_was_hyphen = true;
        } else if c.is_ascii_lowercase() || c.is_ascii_digit() {
            previous_was_hyphen = false;
        } else {
            return false;
        }
    }
    true
}

/// Validate the skill directory at `dir` (a `SKILL.md` path is also accepted).
pub fn validate_skill_dir(dir: &Path) -> Result<ValidatedSkill> {
    let path = if dir.file_name().is_some_and(|n| n == SKILL_FILENAME) {
        dir.to_path_buf()
    } else {
        dir.join(SKILL_FILENAME)
    };
    let skill_dir = path.parent().map(Path::to_path_buf).unwrap_or_default();
    let folder = skill_dir
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| PackagingError::MissingFolderName {
            path: skill_dir.clone(),
        })?
        .to_owned();

    let content = fs::read_to_string(&path).map_err(|source| {
        if source.kind() == io::ErrorKind::NotFound {
            PackagingError::Load(LoadError::MissingFile { path: path.clone() })
        } else {
            PackagingError::Io {
                operation: "read skill file",
                path: path.clone(),
                source,
            }
        }
    })?;
    let frontmatter = parse_frontmatter(&content, &path)?;
    if !is_valid_skill_name(&frontmatter.name) {
        return Err(PackagingError::InvalidName {
            name: frontmatter.name.clone(),
        });
    }
    if frontmatter.description.trim().is_empty() {
        return Err(PackagingError::EmptyDescription { dir: skill_dir });
    }
    if folder != frontmatter.name {
        return Err(PackagingError::NameMismatch {
            folder,
            frontmatter: frontmatter.name.clone(),
        });
    }
    let (_text, body) = split_frontmatter(&content, &path)?;
    Ok(ValidatedSkill {
        name: frontmatter.name,
        description: frontmatter.description,
        body: body.to_owned(),
        path,
        dir: skill_dir,
        model_invocation_disabled: frontmatter.model_invocation_disabled,
    })
}

/// Scaffold a new skill `<dest_parent>/<name>/SKILL.md` with real files.
///
/// Refuses to touch an existing directory. `dest_parent` is created if
/// needed. Returns the new skill directory.
pub fn scaffold(name: &str, description: &str, dest_parent: &Path) -> Result<PathBuf> {
    if !is_valid_skill_name(name) {
        return Err(PackagingError::InvalidName {
            name: name.to_owned(),
        });
    }
    let skill_dir = dest_parent.join(name);
    if description.trim().is_empty() {
        return Err(PackagingError::EmptyDescription { dir: skill_dir });
    }
    if description.contains('\n') || description.contains('\r') {
        return Err(PackagingError::InvalidDescription {
            problem: "description must fit on a single frontmatter line".to_owned(),
        });
    }
    if skill_dir.exists() {
        return Err(PackagingError::AlreadyExists { path: skill_dir });
    }
    fs::create_dir_all(dest_parent).map_err(|source| PackagingError::Io {
        operation: "create skills parent directory",
        path: dest_parent.to_path_buf(),
        source,
    })?;
    match fs::create_dir(&skill_dir) {
        Ok(()) => {}
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {
            return Err(PackagingError::AlreadyExists { path: skill_dir });
        }
        Err(source) => {
            return Err(PackagingError::Io {
                operation: "create skill directory",
                path: skill_dir,
                source,
            });
        }
    }
    let content = format!(
        "---\nname: {name}\ndescription: {description}\n---\n\n# {name}\n\n{description}\n"
    );
    let skill_file = skill_dir.join(SKILL_FILENAME);
    if let Err(source) = fs::write(&skill_file, content) {
        let _ = fs::remove_dir_all(&skill_dir);
        return Err(PackagingError::Io {
            operation: "write skill file",
            path: skill_file,
            source,
        });
    }
    Ok(skill_dir)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::loading::load_skill;
    use std::fs;

    fn write_skill(parent: &Path, folder: &str, name: &str, description: &str) -> PathBuf {
        let dir = parent.join(folder);
        fs::create_dir_all(&dir).expect("mkdir skill");
        fs::write(
            dir.join(SKILL_FILENAME),
            format!("---\nname: {name}\ndescription: {description}\n---\nbody\n"),
        )
        .expect("write SKILL.md");
        dir
    }

    #[test]
    fn name_pattern_hand_check() {
        for valid in ["a", "skill1", "my-skill", "a1-b2"] {
            assert!(is_valid_skill_name(valid), "{valid}");
        }
        for invalid in [
            "",
            "My-Skill",
            "my_skill",
            "-lead",
            "trail-",
            "double--hyphen",
            "sp ace",
        ] {
            assert!(!is_valid_skill_name(invalid), "{invalid}");
        }
    }

    #[test]
    fn validates_matching_skill_and_rejects_mismatch() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let ok = write_skill(tmp.path(), "demo", "demo", "desc");
        let validated = validate_skill_dir(&ok).expect("validate ok");
        assert_eq!(validated.name, "demo");
        assert_eq!(validated.body, "body\n");

        let mismatched = write_skill(tmp.path(), "alpha", "beta", "desc");
        assert!(matches!(
            validate_skill_dir(&mismatched),
            Err(PackagingError::NameMismatch { .. })
        ));
    }

    #[test]
    fn rejects_invalid_name_and_empty_description() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let bad_name = write_skill(tmp.path(), "Bad_Name", "Bad_Name", "desc");
        assert!(matches!(
            validate_skill_dir(&bad_name),
            Err(PackagingError::InvalidName { .. })
        ));

        let empty_desc = write_skill(tmp.path(), "nodesc", "nodesc", "\"\"");
        assert!(matches!(
            validate_skill_dir(&empty_desc),
            Err(PackagingError::EmptyDescription { .. })
        ));
    }

    #[test]
    fn scaffold_writes_loadable_skill_and_refuses_existing() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let parent = tmp.path().join(".agents/skills");
        let dir = scaffold("new-skill", "Does new things", &parent).expect("scaffold");
        assert_eq!(dir, parent.join("new-skill"));
        assert!(dir.join(SKILL_FILENAME).is_file());

        let loaded = load_skill(&dir).expect("load scaffolded");
        assert_eq!(loaded.name, "new-skill");
        assert_eq!(loaded.description, "Does new things");
        validate_skill_dir(&dir).expect("scaffolded validates");

        assert!(matches!(
            scaffold("new-skill", "again", &parent),
            Err(PackagingError::AlreadyExists { .. })
        ));
        // Refusal left the original file untouched.
        assert_eq!(
            load_skill(&dir).expect("still loads").description,
            "Does new things"
        );
        assert!(matches!(
            scaffold("Bad Name", "desc", &parent),
            Err(PackagingError::InvalidName { .. })
        ));
    }
}
