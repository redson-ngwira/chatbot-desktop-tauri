//! Discovery of `.canvas.tsx` artifacts under a root directory.
//! Walking rules: skip `.git`/`target`/`node_modules` and hidden
//! (dot-prefixed) dirs/files; symlinks are **never followed**; at
//! most [`MAX_CANVASES`] results, sorted by relative path.
//! Component/title extraction are shallow line scans (see
//! [`parse_component`] / [`parse_title`]), not a TS parser.

use std::{io::Read, path::{Path, PathBuf}};

use crate::artifacts::CanvasArtifact;

/// Hard cap on discovered canvases per root.
pub const MAX_CANVASES: usize = 500;

/// Directory names never descended into (in addition to any
/// dot-prefixed hidden directory).
const SKIPPED_DIRS: &[&str] = &[".git", "target", "node_modules"];

/// Discover every `*.canvas.tsx` under `root`, sorted by relative
/// path, capped at [`MAX_CANVASES`].
///
/// A missing or non-directory `root` yields an empty vec — discovery
/// is a best-effort scan, so unreadable entries are skipped rather
/// than failing the whole walk. Traversal visits entries in sorted
/// name order, so which 500 survive the cap is deterministic.
pub fn discover_canvases(root: &Path) -> Vec<CanvasArtifact> {
    let mut found: Vec<CanvasArtifact> = Vec::new();
    if !root.is_dir() {
        return found;
    }

    // Iterative DFS with an explicit stack; each directory's
    // entries are processed in sorted name order.
    let mut stack: Vec<PathBuf> = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        if found.len() >= MAX_CANVASES {
            break;
        }
        let Ok(read_dir) = std::fs::read_dir(&dir) else {
            continue;
        };
        let mut entries: Vec<_> = read_dir.flatten().collect();
        entries.sort_by_key(|entry| entry.file_name());

        // Push subdirectories in reverse so traversal pops them in
        // name order; files in this dir are handled in name order.
        // Collect subdirs first, then process files, then push.
        let mut subdirs: Vec<PathBuf> = Vec::new();
        for entry in &entries {
            if found.len() >= MAX_CANVASES {
                break;
            }
            let Ok(file_type) = entry.file_type() else {
                continue;
            };
            if file_type.is_symlink() {
                continue; // never follow symlinks
            }
            let path = entry.path();
            if file_type.is_dir() {
                let name = entry.file_name().to_string_lossy().into_owned();
                if name.starts_with('.') || SKIPPED_DIRS.contains(&name.as_str()) {
                    continue;
                }
                subdirs.push(path);
            } else if file_type.is_file() && is_canvas_file(&path) {
                found.push(artifact_for(root, &path));
            }
        }
        for subdir in subdirs.into_iter().rev() {
            stack.push(subdir);
        }
    }

    found.sort_by(|a, b| a.path.cmp(&b.path));
    found.truncate(MAX_CANVASES);
    found
}

/// Whether `path`'s file name ends with `.canvas.tsx`. Hidden
/// (dot-prefixed) files are skipped, like hidden directories.
fn is_canvas_file(path: &Path) -> bool {
    path.file_name()
        .map(|name| {
            let name = name.to_string_lossy();
            !name.starts_with('.') && (name.ends_with(".canvas.tsx") || name.ends_with(".canvas.json") || name.ends_with(".canvas.html"))
        })
        .unwrap_or(false)
}

/// Build the artifact for one canvas file: relative `/`-separated
/// path plus heuristic component/title parsed from its contents.
/// Unreadable files still produce an artifact (with `None`s).
fn artifact_for(root: &Path, path: &Path) -> CanvasArtifact {
    let relative = path
        .strip_prefix(root)
        .unwrap_or(path)
        .components()
        .map(|c| c.as_os_str().to_string_lossy().into_owned())
        .collect::<Vec<_>>()
        .join("/");

    let bytes = std::fs::File::open(path).and_then(|file| {
        let mut bytes = Vec::new();
        file.take(64 * 1024 + 1).read_to_end(&mut bytes)?;
        Ok(bytes)
    });
    let (component, title) = match bytes {
        Ok(bytes) if bytes.len() <= 64 * 1024 && relative.ends_with(".canvas.json") => {
            (None, document_title(&bytes))
        }
        Ok(bytes) if bytes.len() <= 64 * 1024 && relative.ends_with(".canvas.html") => {
            (None, html_title(&bytes))
        }
        Ok(bytes) if bytes.len() <= 64 * 1024 => {
            let text = String::from_utf8_lossy(&bytes);
            (parse_component(&text), parse_title(&text))
        }
        _ => (None, None),
    };
    CanvasArtifact {
        path: relative,
        component,
        title,
    }
}

/// Display label for a self-contained HTML canvas.
pub fn html_title(bytes: &[u8]) -> Option<String> {
    let html = std::str::from_utf8(bytes).ok()?;
    let lowercase = html.to_ascii_lowercase();
    let start = lowercase.find("<title>")? + "<title>".len();
    let end = start + lowercase.get(start..)?.find("</title>")?;
    let title = html.get(start..end)?.trim();
    (!title.is_empty() && !title.contains('<') && title.chars().count() <= 120)
        .then(|| title.to_owned())
}

/// A version-one declarative canvas document's title.
pub fn document_title(bytes: &[u8]) -> Option<String> {
    let value: serde_json::Value = serde_json::from_slice(bytes).ok()?;
    if value["version"].as_u64()? != 1 || value["blocks"].as_array()?.is_empty() {
        return None;
    }
    let title = value["title"].as_str()?.trim();
    (!title.is_empty() && title.chars().count() <= 120).then(|| title.to_owned())
}

/// Extract a title from the first standalone `title: "..."` /
/// `title: '...'` string literal found (single line; `subtitle:`
/// does not match). Returns `None` when no such literal exists —
/// filenames are never used as titles.
pub fn parse_title(content: &str) -> Option<String> {
    for line in content.lines() {
        // First `title:` not glued to a preceding identifier char.
        let mut search_from = 0;
        let idx = loop {
            let Some(rel) = line[search_from..].find("title:") else {
                break None;
            };
            let idx = search_from + rel;
            let boundary_ok = idx == 0 || {
                let prev = line[..idx].chars().next_back().expect("non-empty prefix");
                !prev.is_alphanumeric() && prev != '_'
            };
            if boundary_ok {
                break Some(idx);
            }
            search_from = idx + "title:".len();
        };
        let Some(idx) = idx else {
            continue;
        };
        let rest = line[idx + "title:".len()..].trim_start();
        let mut chars = rest.chars();
        let Some(quote) = chars.next().filter(|c| matches!(c, '"' | '\'' | '`')) else {
            continue;
        };
        let mut title = String::new();
        for ch in chars {
            if ch == quote {
                break;
            }
            title.push(ch);
        }
        let title = title.trim();
        if !title.is_empty() {
            return Some(title.to_string());
        }
    }
    None
}

/// Heuristic component-name extraction from `.canvas.tsx` source.
/// First pass, in file order: `export default function <Name>`,
/// `export default const <Name>`, or bare `export default <Name>;`.
/// Second pass: first uppercase `const <Name>` / `function <Name>`.
/// Names must be plain identifiers (`[A-Za-z_$][A-Za-z0-9_$]*`).
/// Line-scan heuristic, not a parser: matches inside comments or
/// strings would also match.
pub fn parse_component(content: &str) -> Option<String> {
    // Pass 1: explicit default exports, in file order.
    for line in content.lines() {
        let trimmed = line.trim_start();
        if let Some(rest) = trimmed.strip_prefix("export default function ") {
            if let Some(name) = take_identifier(rest) {
                return Some(name);
            }
        } else if let Some(rest) = trimmed.strip_prefix("export default const ") {
            if let Some(name) = take_identifier(rest) {
                return Some(name);
            }
        } else if let Some(rest) = trimmed.strip_prefix("export default ")
            && let Some(name) = take_identifier(rest)
            && name != "function"
            && name != "class"
        {
            // `export default Chart;` — but not anonymous/function
            // expressions whose first token is a keyword.
            return Some(name);
        }
    }

    // Pass 2: first capitalised `const`/`function` declaration.
    for line in content.lines() {
        let trimmed = line.trim_start();
        let rest = trimmed
            .strip_prefix("const ")
            .or_else(|| trimmed.strip_prefix("function "));
        if let Some(rest) = rest
            && let Some(name) = take_identifier(rest)
            && name.chars().next().is_some_and(|c| c.is_ascii_uppercase())
        {
            return Some(name);
        }
    }
    None
}

/// Leading identifier of `text`, if `text` starts with one.
fn take_identifier(text: &str) -> Option<String> {
    let mut ident = String::new();
    for (i, ch) in text.char_indices() {
        let valid = if i == 0 {
            ch.is_ascii_alphabetic() || ch == '_' || ch == '$'
        } else {
            ch.is_ascii_alphanumeric() || ch == '_' || ch == '$'
        };
        if !valid {
            break;
        }
        ident.push(ch);
    }
    if ident.is_empty() { None } else { Some(ident) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write as _;

    struct TestDir(std::path::PathBuf);

    impl TestDir {
        fn new(tag: &str) -> Self {
            static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
            let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            let nanos = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let path = std::env::temp_dir().join(format!(
                "redchats-agent-canvas-{tag}-{}-{nanos}-{n}",
                std::process::id()
            ));
            std::fs::create_dir_all(&path).expect("create temp dir");
            Self(path)
        }

        fn write(&self, rel: &str, content: &str) {
            let path = self.0.join(rel);
            if let Some(parent) = path.parent() {
                std::fs::create_dir_all(parent).expect("parent dirs");
            }
            let mut file = std::fs::File::create(&path).expect("create file");
            file.write_all(content.as_bytes()).expect("write file");
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn component_parse_variants() {
        // export default function
        assert_eq!(
            parse_component("export default function RevenueChart() { return null; }"),
            Some("RevenueChart".into())
        );
        // export default const
        assert_eq!(
            parse_component("export default const Board = () => null;"),
            Some("Board".into())
        );
        // bare default export identifier
        assert_eq!(
            parse_component("const Chart = () => null;\nexport default Chart;"),
            Some("Chart".into())
        );
        // plain capitalised const (second pass)
        assert_eq!(
            parse_component("const Panel = () => <div/>;"),
            Some("Panel".into())
        );
        // plain capitalised function (second pass)
        assert_eq!(
            parse_component("function Gauge() { return null; }"),
            Some("Gauge".into())
        );
        // default export wins over an earlier plain const
        assert_eq!(
            parse_component("const Helper = () => null;\nexport default function Main() {}"),
            Some("Main".into())
        );
        // lowercase helpers are not components
        assert_eq!(parse_component("const helper = () => null;"), None);
        assert_eq!(parse_component("export const x = 1;"), None);
        assert_eq!(parse_component(""), None);
        // leading whitespace tolerated
        assert_eq!(
            parse_component("  export default function Indented() {}"),
            Some("Indented".into())
        );
    }

    #[test]
    fn title_parse_variants() {
        assert_eq!(
            parse_title("const meta = { title: \"Revenue Board\" };"),
            Some("Revenue Board".into())
        );
        assert_eq!(parse_title("title: 'Single'"), Some("Single".into()));
        assert_eq!(parse_title("title: `Template`"), Some("Template".into()));
        assert_eq!(parse_title("no title here"), None);
        assert_eq!(parse_title("title: someVariable"), None);
        assert_eq!(parse_title("title: \"\""), None);
        // `subtitle:` must not masquerade as `title:`.
        assert_eq!(parse_title("subtitle: \"Not a title\""), None);
        assert_eq!(
            parse_title("subtitle: \"x\", title: \"Real\""),
            Some("Real".into())
        );
    }

    #[test]
    fn discovery_finds_nested_and_skips_excluded_dirs() {
        let dir = TestDir::new("nested");
        dir.write(
            "top.canvas.tsx",
            "export default function Top() { return null; }",
        );
        dir.write(
            "boards/deep/revenue.canvas.tsx",
            "export default const Revenue = () => null;\nconst meta = { title: \"Revenue\" };",
        );
        dir.write("boards/plain.tsx", "export default function Plain() {}");
        dir.write(
            "node_modules/pkg/skip.canvas.tsx",
            "export default function Skip() {}",
        );
        dir.write(
            "target/skip.canvas.tsx",
            "export default function Skip() {}",
        );
        dir.write(".git/skip.canvas.tsx", "export default function Skip() {}");
        dir.write(
            ".hidden/skip.canvas.tsx",
            "export default function Skip() {}",
        );
        dir.write(
            "boards/.secret.canvas.tsx",
            "export default function Skip() {}",
        );
        dir.write(
            "boards/notcanvas.canvas.ts",
            "export default function Nope() {}",
        );

        let found = discover_canvases(dir.path());
        let paths: Vec<&str> = found.iter().map(|a| a.path.as_str()).collect();
        assert_eq!(
            paths,
            ["boards/deep/revenue.canvas.tsx", "top.canvas.tsx"],
            "found: {found:?}"
        );

        let revenue = &found[0];
        assert_eq!(revenue.component.as_deref(), Some("Revenue"));
        assert_eq!(revenue.title.as_deref(), Some("Revenue"));
        assert_eq!(revenue.id(), "boards-deep-revenue-canvas-tsx");

        let top = &found[1];
        assert_eq!(top.component.as_deref(), Some("Top"));
        assert_eq!(top.title, None);
    }

    #[test]
    fn discovery_missing_root_is_empty() {
        let missing = std::env::temp_dir().join(format!(
            "redchats-agent-canvas-missing-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&missing);
        assert!(discover_canvases(&missing).is_empty());
    }

    #[test]
    fn discovery_is_sorted_by_relative_path() {
        let dir = TestDir::new("sorted");
        dir.write("z.canvas.tsx", "export default function Z() {}");
        dir.write("a.canvas.tsx", "export default function A() {}");
        dir.write("m/n.canvas.tsx", "export default function N() {}");
        let paths: Vec<String> = discover_canvases(dir.path())
            .into_iter()
            .map(|a| a.path)
            .collect();
        assert_eq!(paths, ["a.canvas.tsx", "m/n.canvas.tsx", "z.canvas.tsx"]);
    }

    #[test]
    fn discovery_caps_at_500() {
        let dir = TestDir::new("cap");
        for i in 0..505 {
            dir.write(
                &format!("c{i:03}.canvas.tsx"),
                "export default function C() {}",
            );
        }
        let found = discover_canvases(dir.path());
        assert_eq!(found.len(), MAX_CANVASES);
        assert!(found.windows(2).all(|w| w[0].path < w[1].path));
    }

    #[cfg(unix)]
    #[test]
    fn discovery_does_not_follow_symlinks() {
        let dir = TestDir::new("symlink");
        dir.write("real.canvas.tsx", "export default function Real() {}");
        dir.write(
            "elsewhere/outside.canvas.tsx",
            "export default function Out() {}",
        );
        std::os::unix::fs::symlink(dir.0.join("real.canvas.tsx"), dir.0.join("link.canvas.tsx"))
            .expect("symlink file");
        std::os::unix::fs::symlink(dir.0.join("elsewhere"), dir.0.join("linked-dir"))
            .expect("symlink dir");

        let paths: Vec<String> = discover_canvases(dir.path())
            .into_iter()
            .map(|a| a.path)
            .collect();
        // Symlinked file and symlinked dir contents are absent; the
        // real file and the real directory's own canvas remain.
        assert_eq!(paths, ["elsewhere/outside.canvas.tsx", "real.canvas.tsx"]);
    }
}
