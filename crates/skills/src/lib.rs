//! Skills discovery, loading and packaging.
//!
//! A skill is a directory containing a `SKILL.md` file whose YAML
//! frontmatter (`name`, `description`, optional
//! `disable-model-invocation`) is followed by a markdown body. Skills are
//! found under `<root>/.agents/skills` and `<root>/.cursor/skills`
//! (see [`discovery`]), loaded with [`loading::load_skill`], and checked
//! or created with [`packaging`].

pub mod discovery;
pub mod loading;
pub mod packaging;

pub use discovery::{DiscoveryIssue, DiscoveryReport, SkillSummary, discover};
pub use loading::{LoadError, LoadedSkill, load_skill};
pub use packaging::{PackagingError, ValidatedSkill, scaffold, validate_skill_dir};
