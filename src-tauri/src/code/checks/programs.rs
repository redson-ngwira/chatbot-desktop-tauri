//! Program catalog + path-pinned resolution + argv planning (RP-I8,
//! RP-H3/H5, RP-M1 program leg). Fresh code.
//!
//! Catalog text is **trusted host configuration**, never model output:
//! one `name program [fixed-args…]` entry per line (`#` comments and
//! blank lines allowed). Programs resolve only under canonical system
//! prefixes — never the current directory, never the caller's `PATH`
//! (no first-token allowlists, no cwd/PATHEXT shadowing). A planned
//! command is an argv array; user arguments are positional data only
//! and are never interpolated into a shell bootstrap string (G-13).

use redchats_code_core::policy::GrantKey;
use std::fmt;
use std::path::{Component, Path, PathBuf};

/// Fixed POSIX bootstrap for writable commands: the program and every
/// user argument arrive as positional parameters, expanded by `"$@"`
/// without re-evaluation. User data never appears in this string.
pub const SH_BOOTSTRAP: &str = "exec \"$@\"";

/// Every resolution/planning rejection, as a handleable enum.
#[derive(Debug)]
pub enum ProgramError {
    EmptyProgram,
    RelativeProgram(String),
    OutsidePrefixes(PathBuf),
    Traversal(String),
    InvalidName(String),
    DuplicateName(String),
    MalformedLine { line: usize, text: String },
    UnknownEntry(String),
    NotFound(String),
    NotExecutable(PathBuf),
    InvalidArg { index: usize },
}

impl fmt::Display for ProgramError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::EmptyProgram => write!(f, "program is empty"),
            Self::RelativeProgram(p) => write!(f, "program {p:?} must be bare or absolute"),
            Self::OutsidePrefixes(p) => {
                write!(f, "program {} is outside the system prefixes", p.display())
            }
            Self::Traversal(p) => write!(f, "program {p:?} contains a traversal component"),
            Self::InvalidName(n) => write!(f, "catalog entry name {n:?} is invalid"),
            Self::DuplicateName(n) => write!(f, "catalog entry name {n:?} is duplicated"),
            Self::MalformedLine { line, text } => {
                write!(f, "catalog line {line} is malformed: {text:?}")
            }
            Self::UnknownEntry(n) => write!(f, "no catalog entry named {n:?}"),
            Self::NotFound(n) => write!(f, "program {n:?} not found under system prefixes"),
            Self::NotExecutable(p) => write!(f, "program {} is not executable", p.display()),
            Self::InvalidArg { index } => write!(f, "argument {index} contains a NUL byte"),
        }
    }
}

impl std::error::Error for ProgramError {}

/// System prefixes programs may resolve under (RP-I8). macOS adds both
/// Homebrew prefixes (GUI `PATH` never sees them; RP-I5). Windows
/// returns none: PATHEXT shims are undesigned until RP-I7, so every
/// resolution fails closed there (B-WIN).
#[cfg(target_os = "macos")]
const SYSTEM_PREFIXES: &[&str] = &["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"];
#[cfg(target_os = "windows")]
const SYSTEM_PREFIXES: &[&str] = &[];
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
const SYSTEM_PREFIXES: &[&str] = &["/usr/local/bin", "/usr/bin", "/bin"];

pub fn system_prefixes() -> Vec<PathBuf> {
    SYSTEM_PREFIXES.iter().map(PathBuf::from).collect()
}

/// Real-filesystem executable probe for [`resolve_program`]: a regular
/// file with an execute bit on unix; a regular file elsewhere (Windows
/// execution semantics stay B-WIN and no prefix resolves there anyway).
pub fn is_executable_file(path: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::metadata(path).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
    }
    #[cfg(not(unix))]
    {
        std::fs::metadata(path).is_ok_and(|m| m.is_file())
    }
}

/// Is `path` component-wise under any of `prefixes`? A bare prefix
/// itself does not count (a directory is not a program).
fn under_prefix(path: &Path, prefixes: &[PathBuf]) -> bool {
    prefixes.iter().any(|p| path != p && path.starts_with(p))
}

/// Reject `.`/`..`/drive-prefix components lexically. The root
/// component of an absolute path is allowed — the prefix check in
/// [`resolve_program`] governs absolute forms.
fn reject_traversal(token: &str, path: &Path) -> Result<(), ProgramError> {
    if path.components().any(|c| {
        matches!(
            c,
            Component::CurDir | Component::ParentDir | Component::Prefix(_)
        )
    }) {
        return Err(ProgramError::Traversal(token.to_owned()));
    }
    Ok(())
}

/// Resolve a bare name or an absolute path to a pinned program.
///
/// - Bare name (no separators): tried under each prefix in order; the
///   current directory and caller `PATH` are never consulted.
/// - Absolute path: must be component-wise under a prefix.
/// - Relative path form (`./cargo`, `sub/cargo`): rejected outright,
///   so cwd shadowing is impossible by construction.
///
/// `executable` is injected so the decision is pure-testable; prod
/// callers pass [`is_executable_file`].
pub fn resolve_program(
    token: &str,
    prefixes: &[PathBuf],
    executable: &dyn Fn(&Path) -> bool,
) -> Result<PathBuf, ProgramError> {
    if token.is_empty() {
        return Err(ProgramError::EmptyProgram);
    }
    if token.contains('\0') {
        return Err(ProgramError::Traversal(token.to_owned()));
    }
    let path = Path::new(token);
    if token.contains('/') || token.contains('\\') {
        if !path.is_absolute() {
            return Err(ProgramError::RelativeProgram(token.to_owned()));
        }
        reject_traversal(token, path)?;
        if !under_prefix(path, prefixes) {
            return Err(ProgramError::OutsidePrefixes(path.to_path_buf()));
        }
        return if executable(path) {
            Ok(path.to_path_buf())
        } else {
            Err(ProgramError::NotExecutable(path.to_path_buf()))
        };
    }
    // Bare name: one plain component only.
    reject_traversal(token, path)?;
    for prefix in prefixes {
        let candidate = prefix.join(token);
        if executable(&candidate) {
            return Ok(candidate);
        }
    }
    Err(ProgramError::NotFound(token.to_owned()))
}

/// One trusted catalog entry: stable name, pinned program, fixed argv
/// prefix supplied by host configuration.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CatalogEntry {
    pub name: String,
    pub program: PathBuf,
    pub fixed_args: Vec<String>,
}

/// A parsed, resolved catalog. Entries keep definition order.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Catalog {
    entries: Vec<CatalogEntry>,
}

impl Catalog {
    pub fn entries(&self) -> &[CatalogEntry] {
        &self.entries
    }

    pub fn get(&self, name: &str) -> Option<&CatalogEntry> {
        self.entries.iter().find(|e| e.name == name)
    }

    /// Parse trusted host catalog text, resolving every program.
    /// Malformed lines, invalid/duplicate names, and unresolvable
    /// programs fail the whole parse (fail-closed).
    pub fn parse(
        text: &str,
        prefixes: &[PathBuf],
        executable: &dyn Fn(&Path) -> bool,
    ) -> Result<Catalog, ProgramError> {
        let mut entries: Vec<CatalogEntry> = Vec::new();
        for (index, raw) in text.lines().enumerate() {
            let line = raw.trim();
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            let malformed = || ProgramError::MalformedLine {
                line: index + 1,
                text: raw.to_owned(),
            };
            let mut words = line.split_whitespace();
            let (Some(name), Some(program_token)) = (words.next(), words.next()) else {
                return Err(malformed());
            };
            if !valid_entry_name(name) {
                return Err(ProgramError::InvalidName(name.to_owned()));
            }
            if entries.iter().any(|e| e.name == name) {
                return Err(ProgramError::DuplicateName(name.to_owned()));
            }
            let program = resolve_program(program_token, prefixes, executable)?;
            entries.push(CatalogEntry {
                name: name.to_owned(),
                program,
                fixed_args: words.map(str::to_owned).collect(),
            });
        }
        Ok(Catalog { entries })
    }
}

/// Entry names: `[a-z0-9][a-z0-9_-]*` — host-config identifiers only.
fn valid_entry_name(name: &str) -> bool {
    let mut chars = name.chars();
    match chars.next() {
        Some(c) if c.is_ascii_lowercase() || c.is_ascii_digit() => {}
        _ => return false,
    }
    chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_' || c == '-')
}

/// A planned check invocation: pinned program + argv (never a shell
/// string). The host runner spawns exactly this (protocol wave).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlannedCommand {
    pub program: PathBuf,
    pub args: Vec<String>,
}

impl PlannedCommand {
    /// Key-scoped Always grant for exactly this call (RP-H3): any
    /// different argv is a different grant.
    pub fn grant_key(&self) -> GrantKey {
        GrantKey::check_program(self.program.clone(), self.args.clone())
    }

    /// G-13 argv form for the fixed `sh` bootstrap: user data rides
    /// only in positional argv after the `"sh"` placeholder, never in
    /// [`SH_BOOTSTRAP`] itself.
    pub fn shell_positional_argv(&self) -> Vec<String> {
        let mut argv = vec![
            "sh".to_owned(),
            "-c".to_owned(),
            SH_BOOTSTRAP.to_owned(),
            "sh".to_owned(),
            self.program.to_string_lossy().into_owned(),
        ];
        argv.extend(self.args.iter().cloned());
        argv
    }
}

/// Plan `entry` with `user_args` appended after the catalog's fixed
/// args. NUL-bearing arguments are rejected before any spawn attempt.
pub fn plan(
    catalog: &Catalog,
    entry: &str,
    user_args: &[String],
) -> Result<PlannedCommand, ProgramError> {
    let found = catalog
        .get(entry)
        .ok_or_else(|| ProgramError::UnknownEntry(entry.to_owned()))?;
    validate_args(user_args)?;
    let mut args = found.fixed_args.clone();
    args.extend(user_args.iter().cloned());
    Ok(PlannedCommand {
        program: found.program.clone(),
        args,
    })
}

/// Argv discipline: no NUL bytes (execve strings are NUL-terminated).
/// Shell metacharacters need no rejection — argv is never re-parsed by
/// a shell (see [`PlannedCommand::shell_positional_argv`]).
pub fn validate_args(args: &[String]) -> Result<(), ProgramError> {
    for (index, arg) in args.iter().enumerate() {
        if arg.contains('\0') {
            return Err(ProgramError::InvalidArg { index });
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    fn prefixes() -> Vec<PathBuf> {
        vec![PathBuf::from("/usr/local/bin"), PathBuf::from("/usr/bin")]
    }

    fn only(executables: &[&str]) -> impl Fn(&Path) -> bool {
        let set: HashSet<PathBuf> = executables.iter().map(PathBuf::from).collect();
        move |p: &Path| set.contains(p)
    }

    #[test]
    fn bare_name_resolves_under_prefixes_in_order() {
        let probe = only(&["/usr/bin/cargo", "/usr/local/bin/cargo"]);
        let got = resolve_program("cargo", &prefixes(), &probe).unwrap();
        assert_eq!(got, PathBuf::from("/usr/local/bin/cargo"));
    }

    #[test]
    fn cwd_shadowing_is_impossible() {
        // Even if "./cargo" were executable, it is never consulted.
        let probe = only(&["./cargo", "cargo"]);
        assert!(matches!(
            resolve_program("cargo", &prefixes(), &probe),
            Err(ProgramError::NotFound(_))
        ));
        assert!(matches!(
            resolve_program("./cargo", &prefixes(), &probe),
            Err(ProgramError::RelativeProgram(_))
        ));
        assert!(matches!(
            resolve_program("sub/cargo", &prefixes(), &probe),
            Err(ProgramError::RelativeProgram(_))
        ));
    }

    #[test]
    fn absolute_path_must_be_under_a_prefix_without_traversal() {
        let probe = only(&["/usr/bin/cargo", "/tmp/evil/cargo"]);
        assert_eq!(
            resolve_program("/usr/bin/cargo", &prefixes(), &probe).unwrap(),
            PathBuf::from("/usr/bin/cargo")
        );
        assert!(matches!(
            resolve_program("/tmp/evil/cargo", &prefixes(), &probe),
            Err(ProgramError::OutsidePrefixes(_))
        ));
        assert!(matches!(
            resolve_program("/usr/bin/../bin/cargo", &prefixes(), &probe),
            Err(ProgramError::Traversal(_))
        ));
        assert!(matches!(
            resolve_program("/usr/bin/missing", &prefixes(), &probe),
            Err(ProgramError::NotExecutable(_))
        ));
        assert!(matches!(
            resolve_program("", &prefixes(), &probe),
            Err(ProgramError::EmptyProgram)
        ));
    }

    #[test]
    fn catalog_parse_plan_and_grant_scope() {
        let probe = only(&["/usr/bin/cargo", "/usr/bin/git"]);
        let catalog = Catalog::parse(
            "# trusted host config\ncargo-test cargo test\n\ngit-status /usr/bin/git status\n",
            &prefixes(),
            &probe,
        )
        .unwrap();
        assert_eq!(catalog.entries().len(), 2);
        let planned = plan(&catalog, "cargo-test", &["--quiet".to_owned()]).unwrap();
        assert_eq!(planned.program, PathBuf::from("/usr/bin/cargo"));
        assert_eq!(planned.args, ["test", "--quiet"]);
        // Grant covers exactly this argv prefix, nothing wider.
        let grant = planned.grant_key();
        assert!(grant.allows_program(&planned.program, &planned.args));
        assert!(!grant.allows_program(&planned.program, &["build".to_owned()]));
        assert!(matches!(
            plan(&catalog, "nope", &[]),
            Err(ProgramError::UnknownEntry(_))
        ));
    }

    #[test]
    fn catalog_parse_rejects_duplicate_invalid_and_malformed() {
        let probe = only(&["/usr/bin/cargo"]);
        assert!(matches!(
            Catalog::parse("a cargo\na cargo\n", &prefixes(), &probe),
            Err(ProgramError::DuplicateName(_))
        ));
        assert!(matches!(
            Catalog::parse("Bad_Name cargo\n", &prefixes(), &probe),
            Err(ProgramError::InvalidName(_))
        ));
        assert!(matches!(
            Catalog::parse("lonely\n", &prefixes(), &probe),
            Err(ProgramError::MalformedLine { .. })
        ));
        assert!(matches!(
            Catalog::parse("a missing\n", &prefixes(), &probe),
            Err(ProgramError::NotFound(_))
        ));
    }

    #[test]
    fn argv_discipline_nul_rejected_and_bootstrap_positional_only() {
        let probe = only(&["/usr/bin/cargo"]);
        let catalog = Catalog::parse("t cargo\n", &prefixes(), &probe).unwrap();
        assert!(matches!(
            plan(&catalog, "t", &["ok".to_owned(), "bad\0arg".to_owned()]),
            Err(ProgramError::InvalidArg { index: 1 })
        ));
        let evil = "$(rm -rf ~); `id`".to_owned();
        let planned = plan(&catalog, "t", std::slice::from_ref(&evil)).unwrap();
        let argv = planned.shell_positional_argv();
        assert!(
            !SH_BOOTSTRAP.contains("rm -rf"),
            "user data must not enter the bootstrap string"
        );
        assert_eq!(argv[2], SH_BOOTSTRAP);
        assert!(
            argv.contains(&evil),
            "user data rides as one positional argv element"
        );
    }
}
