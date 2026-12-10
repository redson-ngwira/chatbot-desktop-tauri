use std::path::Path;

#[cfg(windows)]
const WINDOWS_EXECUTABLE_SUFFIXES: [&str; 4] = [".exe", ".cmd", ".bat", ".com"];

/// Return the key shared by host executable declarations and command lookups.
/// Windows folds ASCII case and ignores a recognized executable suffix.
pub fn executable_lookup_key(raw: &str) -> String {
    #[cfg(windows)]
    {
        let raw = raw.to_ascii_lowercase();
        for suffix in WINDOWS_EXECUTABLE_SUFFIXES {
            if raw.ends_with(suffix) {
                let stripped_len = raw.len() - suffix.len();
                return raw[..stripped_len].to_string();
            }
        }
        raw
    }

    #[cfg(not(windows))]
    {
        raw.to_string()
    }
}

/// Derive a lookup key from the filename when it is valid UTF-8.
pub fn executable_path_lookup_key(path: &Path) -> Option<String> {
    path.file_name()
        .and_then(|name| name.to_str())
        .map(executable_lookup_key)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    fn windows_lookup_key_folds_case_and_strips_suffix() {
        assert_eq!(executable_lookup_key("GIT.EXE"), "git");
        assert_eq!(executable_lookup_key("Git.Cmd"), "git");
        assert_eq!(executable_lookup_key("tool.bat"), "tool");
        assert_eq!(executable_lookup_key("tool.com"), "tool");
        assert_eq!(executable_lookup_key("git"), "git");
        assert_eq!(
            executable_path_lookup_key(Path::new(r"C:\tools\Git.EXE")),
            Some("git".to_string())
        );
    }

    #[cfg(not(windows))]
    #[test]
    fn non_windows_lookup_key_preserves_the_name() {
        assert_eq!(executable_lookup_key("git"), "git");
        assert_eq!(executable_lookup_key("Git.EXE"), "Git.EXE");
        assert_eq!(
            executable_path_lookup_key(Path::new("/usr/bin/git")),
            Some("git".to_string())
        );
        assert_eq!(
            executable_path_lookup_key(Path::new("/usr/bin/Git")),
            Some("Git".to_string())
        );
    }

    #[test]
    fn path_lookup_key_requires_a_file_name() {
        assert_eq!(executable_path_lookup_key(Path::new("/")), None);
    }
}
