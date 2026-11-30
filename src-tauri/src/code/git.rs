use serde::Serialize;
use std::{
    collections::HashMap,
    fs,
    path::{Component, Path},
    process::Command,
};
use tauri::State;

use super::paths::{MAX_FILE_BYTES, root_of};
use super::state::CodeStore;

const MAX_OUTPUT: usize = 512 * 1024;
const MAX_PATCH: usize = 32 * 1024;
const MAX_FILES: usize = 60;
const MAX_PATH: usize = 1024;
const TRUNCATED: &str = "\n[patch truncated for review]\n";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitFile {
    pub path: String,
    pub status: String,
    pub additions: usize,
    pub deletions: usize,
    pub patch: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitSummary {
    pub branch: String,
    pub upstream: String,
    pub additions: usize,
    pub deletions: usize,
    pub files: Vec<GitFile>,
}

fn run_git(root: &Path, args: &[&str]) -> Result<String, String> {
    let output = Command::new("git")
        .arg("-C")
        .arg(root)
        .args(args)
        .output()
        .map_err(|error| format!("Could not start git: {error}"))?;
    if output.stdout.len() > MAX_OUTPUT || output.stderr.len() > MAX_OUTPUT {
        return Err("Git output is too large to review safely.".into());
    }
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}
fn first_line(output: &str) -> String {
    output.lines().next().unwrap_or_default().trim().to_string()
}
fn numstat_lines(output: &str) -> Vec<String> {
    output
        .split('\0')
        .filter(|part| !part.is_empty())
        .map(str::to_string)
        .collect()
}
fn parse_numstat(line: &str) -> Option<GitFile> {
    let mut fields = line.splitn(3, '\t');
    let added = fields.next()?;
    let removed = fields.next()?;
    let path = fields.next().filter(|path| !path.is_empty())?;
    let count = |value: &str| value.parse::<usize>().unwrap_or(0);
    Some(GitFile {
        path: path.to_string(),
        status: "M".into(),
        additions: count(added),
        deletions: count(removed),
        patch: String::new(),
    })
}
fn parse_porcelain(record: &str) -> Option<String> {
    let path = record.strip_prefix("?? ")?;
    (!path.is_empty()).then(|| path.to_string())
}
fn patches(diff: &str) -> HashMap<String, String> {
    let mut result = HashMap::new();
    for section in diff.split("diff --git ").skip(1) {
        let path = section.lines().find_map(|line| {
            let marker = line
                .strip_prefix("+++ ")
                .or_else(|| line.strip_prefix("--- "))?;
            if marker.starts_with("/dev/null") {
                return None;
            }
            let path = marker.split_once('\t').map_or(marker, |(value, _)| value);
            path.strip_prefix("a/")
                .or_else(|| path.strip_prefix("b/"))
                .map(str::to_string)
        });
        if let Some(path) = path {
            result.insert(path, format!("diff --git {section}"));
        }
    }
    result
}
fn added_patch(path: &str, source: &str) -> String {
    let mut patch = format!(
        "diff --git a/{path} b/{path}\nnew file mode 100644\n--- /dev/null\n+++ b/{path}\n@@ -0,0 +1,{} @@\n",
        source.lines().count()
    );
    for line in source.lines() {
        patch.push('+');
        patch.push_str(line);
        patch.push('\n');
    }
    patch
}
fn bounded_patch(patch: &str) -> String {
    if patch.len() <= MAX_PATCH {
        return patch.to_string();
    }
    let mut result = String::from_utf8_lossy(&patch.as_bytes()[..MAX_PATCH]).into_owned();
    result.push_str(TRUNCATED);
    result
}
fn untracked_source(root: &Path, path: &str) -> Option<String> {
    let relative = Path::new(path);
    if path.is_empty() || path.len() > MAX_PATH || relative.is_absolute() {
        return None;
    }
    if relative
        .components()
        .any(|part| !matches!(part, Component::Normal(_)))
    {
        return None;
    }
    let mut cursor = root.to_path_buf();
    for component in relative.components() {
        cursor.push(component);
        if fs::symlink_metadata(&cursor).ok()?.file_type().is_symlink() {
            return None;
        }
    }
    let bytes = fs::read(&cursor).ok()?;
    (bytes.len() <= MAX_FILE_BYTES)
        .then(|| std::str::from_utf8(&bytes).ok())
        .flatten()
        .map(str::to_string)
}
#[tauri::command]
pub async fn code_git_status(state: State<'_, CodeStore>) -> Result<GitSummary, String> {
    let state = state.lock().await;
    let root = root_of(&state)?.to_path_buf();
    drop(state);
    let worktree = run_git(&root, &["rev-parse", "--is-inside-work-tree"])
        .map(|value| first_line(&value) == "true")
        .unwrap_or(false);
    if !worktree {
        return Err("This folder is not a Git repository.".into());
    }
    let branch = first_line(&run_git(&root, &["branch", "--show-current"])?);
    let upstream_args = [
        "rev-parse",
        "--abbrev-ref",
        "--symbolic-full-name",
        "@{upstream}",
    ];
    let upstream = run_git(&root, &upstream_args)
        .map(|value| first_line(&value))
        .unwrap_or_default();
    let numstat = run_git(
        &root,
        &["diff", "--numstat", "-z", "--no-ext-diff", "--no-textconv"],
    )?;
    let diff = run_git(
        &root,
        &["diff", "--unified=3", "--no-ext-diff", "--no-textconv"],
    )?;
    let status = run_git(&root, &["status", "--porcelain", "-z"])?;

    let by_path = patches(&diff);
    let mut files: Vec<GitFile> = numstat_lines(&numstat)
        .iter()
        .filter_map(|line| parse_numstat(line))
        .collect();
    files.sort_by(|a, b| a.path.cmp(&b.path));
    files.truncate(MAX_FILES);
    for file in &mut files {
        if let Some(patch) = by_path.get(&file.path) {
            file.patch = bounded_patch(patch);
        }
    }
    for record in status.split('\0') {
        if files.len() >= MAX_FILES {
            break;
        }
        let Some(path) = parse_porcelain(record) else {
            continue;
        };
        if files.iter().any(|file| file.path == path) {
            continue;
        }
        let Some(source) = untracked_source(&root, &path) else {
            continue;
        };
        files.push(GitFile {
            additions: source.lines().count(),
            status: "??".into(),
            deletions: 0,
            patch: bounded_patch(&added_patch(&path, &source)),
            path,
        });
    }
    files.sort_by(|a, b| a.path.cmp(&b.path));
    files.truncate(MAX_FILES);
    Ok(GitSummary {
        additions: files.iter().map(|file| file.additions).sum(),
        branch,
        deletions: files.iter().map(|file| file.deletions).sum(),
        upstream,
        files,
    })
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_numstat_lines() {
        let file = parse_numstat("12\t3\tsrc/code.rs").expect("numstat");
        assert_eq!(file.path, "src/code.rs");
        assert_eq!(file.status, "M");
        assert_eq!((file.additions, file.deletions), (12, 3));
        let binary = parse_numstat("-\t-\tassets/logo.png").expect("binary numstat");
        assert_eq!((binary.additions, binary.deletions), (0, 0));
        assert_eq!(
            numstat_lines("2\t1\ttracked.txt\0"),
            vec!["2\t1\ttracked.txt"]
        );
        assert!(parse_numstat("malformed").is_none());
    }

    #[test]
    fn parses_porcelain_untracked_records() {
        let path = parse_porcelain("?? src/new_file.rs").expect("untracked");
        assert_eq!(path, "src/new_file.rs");
        let spaced = parse_porcelain("?? src/with space.rs").expect("spaced path");
        assert_eq!(spaced, "src/with space.rs");
        assert!(parse_porcelain(" M src/tracked.rs").is_none());
        assert!(parse_porcelain("?? ").is_none());
    }
}
