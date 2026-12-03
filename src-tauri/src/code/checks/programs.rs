#[cfg(target_os = "linux")]
use std::path::{Path, PathBuf};

pub(super) const PROGRAMS: &[&str] = &[
    "bun", "cargo", "cmake", "go", "gofmt", "make", "ninja", "node", "npm", "pnpm", "pytest",
    "python3", "rg", "rustc", "rustfmt", "tsc", "uv", "yarn",
];

#[cfg(target_os = "linux")]
const SYSTEM_PATHS: &[&str] = &["/usr/local/go/bin", "/usr/bin", "/bin", "/usr/local/bin"];

pub(super) fn valid(program: &str) -> bool {
    if program.is_empty() || program.len() > 160 {
        return false;
    }
    let name = |part: &str| {
        part.as_bytes()
            .first()
            .is_some_and(u8::is_ascii_alphanumeric)
            && part
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || b"._+-".contains(&byte))
    };
    program
        .strip_prefix("./")
        .map_or_else(|| name(program), |path| path.split('/').all(name))
}

#[cfg(target_os = "linux")]
pub(super) fn executable(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    path.metadata()
        .is_ok_and(|metadata| metadata.is_file() && metadata.permissions().mode() & 0o111 != 0)
}

#[cfg(target_os = "linux")]
pub(super) fn installed(program: &str) -> Option<PathBuf> {
    SYSTEM_PATHS
        .iter()
        .map(|dir| Path::new(dir).join(program))
        .find(|path| {
            path.canonicalize()
                .is_ok_and(|resolved| resolved.starts_with("/usr") || resolved.starts_with("/bin"))
                && executable(path)
        })
}
