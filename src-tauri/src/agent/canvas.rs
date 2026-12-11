//! Canvas discovery host command: `agent_canvas_list`.
//!
//! Delegates to `redchats_agent_canvas::discover_canvases` (the
//! `.canvas.tsx` line-scan registry); this module only fences the
//! root, maps artifacts onto the wire DTO, and runs the walk on a
//! blocking thread. Discovery lists artifacts from the project tree
//! AND the `~/.redchats/projects/<slug>/canvases` home library; the
//! frontend renders `.canvas.tsx` live, `.canvas.json` typed and
//! `.canvas.html` sandboxed (see `home_layout`).

use super::host::validate_root_dir;
use serde::{Deserialize, Serialize};
use std::path::Path;

/// One discovered canvas (`canvas.ts` `CanvasListItem`): relative
/// `/`-separated path plus the crate's parsed component/title.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasListItem {
    pub path: String,
    pub component: Option<String>,
    pub title: Option<String>,
    /// True when the file lives in the `~/.redchats/projects/<slug>/`
    /// `canvases/` library instead of the project tree; `path` is
    /// then relative to that directory and reads go through
    /// `agent_canvas_read_home`.
    #[serde(default)]
    pub home: bool,
}

impl From<redchats_agent_canvas::CanvasArtifact> for CanvasListItem {
    fn from(artifact: redchats_agent_canvas::CanvasArtifact) -> Self {
        Self {
            path: artifact.path,
            component: artifact.component,
            title: artifact.title,
            home: false,
        }
    }
}

impl CanvasListItem {
    fn home_item(artifact: redchats_agent_canvas::CanvasArtifact) -> Self {
        Self { home: true, ..Self::from(artifact) }
    }
}

/// Merge project discovery with the home canvas library for `root`.
pub fn canvas_list_with_home(root: &Path, home: Option<&Path>) -> Result<Vec<CanvasListItem>, String> {
    let mut items = canvas_list_inner(root)?;
    if let Some(home) = home {
        let dir = super::home_layout::home_canvas_dir(home, root);
        if dir.is_dir() {
            let mut home_items: Vec<CanvasListItem> =
                redchats_agent_canvas::discover_canvases(&dir).into_iter().map(CanvasListItem::home_item).collect();
            home_items.sort_by(|a, b| a.path.cmp(&b.path));
            items.extend(home_items);
        }
    }
    Ok(items)
}

/// `agent_canvas_list` core: validate the root (exists, is a
/// directory, canonicalised), then discover `.canvas.tsx` files
/// under it, sorted by relative path (the crate already sorts;
/// the sort here pins the wire contract regardless).
pub fn canvas_list_inner(root: &Path) -> Result<Vec<CanvasListItem>, String> {
    let root = validate_root_dir(root)?;
    let mut items: Vec<CanvasListItem> = redchats_agent_canvas::discover_canvases(&root)
        .into_iter()
        .map(CanvasListItem::from)
        .collect();
    items.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(items)
}

#[tauri::command]
pub async fn agent_canvas_list(app: tauri::AppHandle, root: String) -> Result<Vec<CanvasListItem>, String> {
    use tauri::Manager;
    let home = app.path().home_dir().ok();
    tauri::async_runtime::spawn_blocking(move || canvas_list_with_home(Path::new(&root), home.as_deref()))
        .await
        .map_err(|error| format!("canvas task failed to join: {error}"))?
}

/// Read one home-library canvas source (fenced; see
/// `home_layout::read_home_canvas`).
#[tauri::command]
pub fn agent_canvas_read_home(app: tauri::AppHandle, root: String, path: String) -> Result<String, String> {
    use tauri::Manager;
    let home = app.path().home_dir().map_err(|e| format!("home directory unavailable: {e}"))?;
    let root = validate_root_dir(Path::new(&root))?;
    super::home_layout::read_home_canvas(&home, &root, &path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write as _;
    use std::sync::atomic::{AtomicU64, Ordering};

    struct TestDir(std::path::PathBuf);

    impl TestDir {
        fn new(tag: &str) -> Self {
            static COUNTER: AtomicU64 = AtomicU64::new(0);
            let n = COUNTER.fetch_add(1, Ordering::Relaxed);
            let nanos = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let path = std::env::temp_dir().join(format!(
                "redchats-agent-canvas-host-{tag}-{}-{nanos}-{n}",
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
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn inner_discovers_nested_fixtures_sorted() {
        let dir = TestDir::new("nested");
        dir.write(
            "alpha.canvas.tsx",
            "export default function Alpha() { return null; }",
        );
        dir.write(
            "boards/revenue.canvas.tsx",
            "export default const Revenue = () => null;\nconst meta = { title: \"Revenue Board\" };",
        );
        // Plain const component (second parse pass) + a non-canvas file.
        dir.write("boards/panel.canvas.tsx", "const Panel = () => null;");
        dir.write("boards/plain.tsx", "export default function Plain() {}");

        let items = canvas_list_inner(&dir.0).expect("canvas list");
        let paths: Vec<&str> = items.iter().map(|i| i.path.as_str()).collect();
        assert_eq!(
            paths,
            [
                "alpha.canvas.tsx",
                "boards/panel.canvas.tsx",
                "boards/revenue.canvas.tsx"
            ],
            "items: {items:?}"
        );
        assert_eq!(items[0].component.as_deref(), Some("Alpha"));
        assert_eq!(items[0].title, None);
        assert_eq!(items[1].component.as_deref(), Some("Panel"));
        assert_eq!(items[2].component.as_deref(), Some("Revenue"));
        assert_eq!(items[2].title.as_deref(), Some("Revenue Board"));

        // Wire DTO is camelCase field-for-field.
        let json = serde_json::to_string(&items[2]).expect("serialize item");
        assert!(
            json.contains("\"path\":\"boards/revenue.canvas.tsx\""),
            "{json}"
        );
        assert!(json.contains("\"component\":\"Revenue\""), "{json}");
        assert!(json.contains("\"title\":\"Revenue Board\""), "{json}");
    }

    #[test]
    fn inner_refuses_missing_and_file_roots() {
        let missing = std::env::temp_dir().join(format!(
            "redchats-agent-canvas-host-missing-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&missing);
        assert!(
            canvas_list_inner(&missing).is_err(),
            "missing root must error"
        );

        let dir = TestDir::new("file-root");
        dir.write("only.canvas.tsx", "export default function Only() {}");
        let file_root = dir.0.join("only.canvas.tsx");
        assert!(
            canvas_list_inner(&file_root).is_err(),
            "a file is not a canvas root"
        );
        assert!(canvas_list_inner(Path::new("")).is_err(), "empty root");
    }
}
