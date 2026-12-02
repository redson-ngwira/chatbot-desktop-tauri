#[cfg(target_os = "linux")]
use std::path::{Path, PathBuf};

pub(super) const PROGRAMS: &[&str] = &[
    "bun", "cargo", "cmake", "go", "gofmt", "make", "ninja", "node", "npm", "pnpm", "pytest",
    "python3", "rg", "rustc", "rustfmt", "tsc", "uv", "yarn",
];

#[cfg(target_os = "linux")]
const SYSTEM_PATHS: &[&str] = &["/usr/local/go/bin", "/usr/bin", "/bin", "/usr/local/bin"];

#[cfg(target_os = "linux")]
pub(super) fn installed(program: &str) -> Option<PathBuf> {
    SYSTEM_PATHS
        .iter()
        .map(|dir| Path::new(dir).join(program))
        .find(|path| {
            use std::os::unix::fs::PermissionsExt;
            path.metadata().is_ok_and(|metadata| {
                metadata.is_file() && metadata.permissions().mode() & 0o111 != 0
            })
        })
}
