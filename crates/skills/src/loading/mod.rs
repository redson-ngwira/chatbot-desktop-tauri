//! Loading a single skill: hand-parsed YAML frontmatter plus markdown body.
//!
//! A skill file is `SKILL.md`: a `---`-delimited YAML frontmatter block
//! (`name`, `description`, optionally `disable-model-invocation: true`)
//! followed by the markdown body. Unknown frontmatter keys are ignored, so
//! newer fields do not break older loaders. This is deliberately a tiny
//! hand parser for flat `key: value` lines, not a general YAML parser.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// File name every skill directory must contain.
pub const SKILL_FILENAME: &str = "SKILL.md";

/// Frontmatter fields parsed from a `SKILL.md` header.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Frontmatter {
    /// Value of the `name:` key (present-but-empty is reported by callers
    /// that require a usable name; see [`load_skill`]).
    pub name: String,
    /// Value of the `description:` key.
    pub description: String,
    /// `true` when `disable-model-invocation: true` was present.
    pub model_invocation_disabled: bool,
}

/// A fully loaded skill.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LoadedSkill {
    /// Frontmatter `name`.
    pub name: String,
    /// Frontmatter `description`.
    pub description: String,
    /// Markdown body after the frontmatter block. Leading blank lines
    /// separating the block from the body are not included.
    pub body: String,
    /// Path of the `SKILL.md` file that was loaded.
    pub path: PathBuf,
    /// Directory containing the `SKILL.md` file.
    pub dir: PathBuf,
    /// Whether `disable-model-invocation: true` was set.
    pub model_invocation_disabled: bool,
}

/// Errors while reading or parsing a skill file.
#[derive(Debug, thiserror::Error)]
pub enum LoadError {
    /// No `SKILL.md` exists at the expected path.
    #[error("skill file not found: {path}")]
    MissingFile {
        /// Expected `SKILL.md` path.
        path: PathBuf,
    },
    /// The skill file exists but could not be read.
    #[error("failed to read skill file {path}: {source}")]
    Io {
        /// Path that could not be read.
        path: PathBuf,
        /// Underlying I/O error.
        #[source]
        source: io::Error,
    },
    /// The file does not start with a `---` frontmatter delimiter.
    #[error("missing YAML frontmatter in {path}")]
    MissingFrontmatter {
        /// Skill file path.
        path: PathBuf,
    },
    /// The opening `---` has no closing `---`.
    #[error("unterminated YAML frontmatter in {path}")]
    UnterminatedFrontmatter {
        /// Skill file path.
        path: PathBuf,
    },
    /// A required frontmatter key (`name`/`description`) is absent.
    #[error("missing required frontmatter field `{field}` in {path}")]
    MissingField {
        /// Skill file path.
        path: PathBuf,
        /// Missing key name.
        field: &'static str,
    },
    /// A frontmatter line or value could not be understood.
    #[error("malformed frontmatter in {path}: {problem}")]
    Malformed {
        /// Skill file path.
        path: PathBuf,
        /// Human-readable description of the problem.
        problem: String,
    },
}

/// Result alias for skill loading.
pub type Result<T> = std::result::Result<T, LoadError>;

/// Split skill text into `(frontmatter_text, body)`.
///
/// The text must start with a `---` line and contain a closing `---` line.
/// `path` is only used for error messages.
pub fn split_frontmatter<'a>(content: &'a str, path: &Path) -> Result<(&'a str, &'a str)> {
    let content = content.strip_prefix('\u{feff}').unwrap_or(content);
    let mut segments = content.split_inclusive('\n');
    let Some(first) = segments.next() else {
        return Err(LoadError::MissingFrontmatter {
            path: path.to_path_buf(),
        });
    };
    if first.trim_end() != "---" {
        return Err(LoadError::MissingFrontmatter {
            path: path.to_path_buf(),
        });
    }
    let mut cursor = first.len();
    for segment in segments {
        if segment.trim_end() == "---" {
            let frontmatter = &content[first.len()..cursor];
            let body = &content[cursor + segment.len()..];
            let body = body.trim_start_matches(['\r', '\n']);
            return Ok((frontmatter, body));
        }
        cursor += segment.len();
    }
    Err(LoadError::UnterminatedFrontmatter {
        path: path.to_path_buf(),
    })
}

fn strip_quotes(value: &str) -> String {
    let bytes = value.as_bytes();
    if bytes.len() >= 2 && bytes[0] == b'"' && bytes[bytes.len() - 1] == b'"' {
        let inner = &value[1..value.len() - 1];
        let mut out = String::with_capacity(inner.len());
        let mut chars = inner.chars();
        while let Some(c) = chars.next() {
            if c == '\\' {
                match chars.next() {
                    Some('"') => out.push('"'),
                    Some('\\') => out.push('\\'),
                    Some('n') => out.push('\n'),
                    Some(other) => {
                        out.push('\\');
                        out.push(other);
                    }
                    None => out.push('\\'),
                }
            } else {
                out.push(c);
            }
        }
        out
    } else if bytes.len() >= 2 && bytes[0] == b'\'' && bytes[bytes.len() - 1] == b'\'' {
        value[1..value.len() - 1].replace("''", "'")
    } else {
        value.to_owned()
    }
}

fn parse_bool(value: &str) -> Option<bool> {
    match value.trim().to_ascii_lowercase().as_str() {
        "true" | "yes" | "on" | "1" => Some(true),
        "false" | "no" | "off" | "0" => Some(false),
        _ => None,
    }
}

/// Parse the frontmatter of skill `content` (used for error messages).
///
/// Supports flat `key: value` lines, blank lines and `#` comments. Values
/// may be single- or double-quoted (quotes are stripped). Unknown keys are
/// ignored, except `disable-model-invocation`, captured as
/// [`Frontmatter::model_invocation_disabled`]. A repeated key keeps the
/// last value. Missing `name`/`description` keys are
/// [`LoadError::MissingField`]; present-but-empty values are returned as
/// empty strings for callers (e.g. packaging validation) to reject with
/// their own typed errors.
pub fn parse_frontmatter(content: &str, path: &Path) -> Result<Frontmatter> {
    let (text, _body) = split_frontmatter(content, path)?;
    let mut name: Option<String> = None;
    let mut description: Option<String> = None;
    let mut model_invocation_disabled = false;
    for (index, raw_line) in text.lines().enumerate() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((key, value)) = line.split_once(':') else {
            return Err(LoadError::Malformed {
                path: path.to_path_buf(),
                problem: format!(
                    "frontmatter line {} is not `key: value`: {line:?}",
                    index + 2
                ),
            });
        };
        let key = key.trim();
        if key.is_empty() {
            return Err(LoadError::Malformed {
                path: path.to_path_buf(),
                problem: format!("frontmatter line {} has an empty key", index + 2),
            });
        }
        let value = strip_quotes(value.trim());
        match key {
            "name" => name = Some(value),
            "description" => description = Some(value),
            "disable-model-invocation" => {
                model_invocation_disabled =
                    parse_bool(&value).ok_or_else(|| LoadError::Malformed {
                        path: path.to_path_buf(),
                        problem: format!("`disable-model-invocation` is not a boolean: {value:?}"),
                    })?;
            }
            _ => {}
        }
    }
    Ok(Frontmatter {
        name: name.ok_or(LoadError::MissingField {
            path: path.to_path_buf(),
            field: "name",
        })?,
        description: description.ok_or(LoadError::MissingField {
            path: path.to_path_buf(),
            field: "description",
        })?,
        model_invocation_disabled,
    })
}

/// Load the skill in `dir` (or the `SKILL.md` file at `dir` itself).
///
/// Empty `name`/`description` values are rejected here as malformed;
/// packaging validation offers finer-grained errors.
pub fn load_skill(dir: &Path) -> Result<LoadedSkill> {
    let path = if dir.file_name().is_some_and(|n| n == SKILL_FILENAME) {
        dir.to_path_buf()
    } else {
        dir.join(SKILL_FILENAME)
    };
    load_skill_file(&path)
}

/// Load and parse the skill file at `path`.
pub fn load_skill_file(path: &Path) -> Result<LoadedSkill> {
    let content = fs::read_to_string(path).map_err(|source| {
        if source.kind() == io::ErrorKind::NotFound {
            LoadError::MissingFile {
                path: path.to_path_buf(),
            }
        } else {
            LoadError::Io {
                path: path.to_path_buf(),
                source,
            }
        }
    })?;
    let frontmatter = parse_frontmatter(&content, path)?;
    if frontmatter.name.trim().is_empty() {
        return Err(LoadError::Malformed {
            path: path.to_path_buf(),
            problem: "frontmatter `name` is empty".to_owned(),
        });
    }
    if frontmatter.description.trim().is_empty() {
        return Err(LoadError::Malformed {
            path: path.to_path_buf(),
            problem: "frontmatter `description` is empty".to_owned(),
        });
    }
    let (_text, body) = split_frontmatter(&content, path)?;
    Ok(LoadedSkill {
        name: frontmatter.name,
        description: frontmatter.description,
        body: body.to_owned(),
        path: path.to_path_buf(),
        dir: path.parent().map(Path::to_path_buf).unwrap_or_default(),
        model_invocation_disabled: frontmatter.model_invocation_disabled,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn write_skill(dir: &Path, content: &str) -> PathBuf {
        fs::create_dir_all(dir).expect("mkdir skill");
        let file = dir.join(SKILL_FILENAME);
        fs::write(&file, content).expect("write SKILL.md");
        file
    }

    #[test]
    fn loads_quoted_values_unknown_keys_and_body() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let dir = tmp.path().join("demo-skill");
        write_skill(
            &dir,
            "---\nname: \"demo-skill\"\ndescription: 'A demo skill'\nlicense: MIT\ndisable-model-invocation: true\n---\n\n# Demo\n\nBody text.\n",
        );
        let loaded = load_skill(&dir).expect("load skill");
        assert_eq!(loaded.name, "demo-skill");
        assert_eq!(loaded.description, "A demo skill");
        assert!(loaded.model_invocation_disabled);
        assert_eq!(loaded.body, "# Demo\n\nBody text.\n");
        assert_eq!(loaded.path, dir.join(SKILL_FILENAME));
        assert_eq!(loaded.dir, dir);
    }

    #[test]
    fn missing_and_unterminated_frontmatter_are_typed_errors() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let dir = tmp.path().join("plain");
        write_skill(&dir, "# No frontmatter\n");
        assert!(matches!(
            load_skill(&dir),
            Err(LoadError::MissingFrontmatter { .. })
        ));

        let dir2 = tmp.path().join("open");
        write_skill(&dir2, "---\nname: open\ndescription: never closed\n");
        assert!(matches!(
            load_skill(&dir2),
            Err(LoadError::UnterminatedFrontmatter { .. })
        ));
    }

    #[test]
    fn missing_name_field_and_missing_file_are_typed_errors() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let dir = tmp.path().join("noname");
        write_skill(&dir, "---\ndescription: present\n---\nbody\n");
        assert!(matches!(
            load_skill(&dir),
            Err(LoadError::MissingField { field: "name", .. })
        ));

        let missing = tmp.path().join("absent");
        assert!(matches!(
            load_skill(&missing),
            Err(LoadError::MissingFile { .. })
        ));
    }
}
