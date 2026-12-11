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

/// Sidecar state file for one canvas (`.canvas.data.json` beside
/// the canvas source), fenced to the project tree or the home
/// canvas library directory.
fn canvas_data_sidecar(
    root: &Path,
    rel: &str,
    home: bool,
    home_dir: Option<&Path>,
) -> Result<std::path::PathBuf, String> {
    if !(rel.ends_with(".canvas.tsx") || rel.ends_with(".canvas.json") || rel.ends_with(".canvas.html")) {
        return Err("only canvas files have state sidecars".to_owned());
    }
    if home {
        let home = home_dir.ok_or("home directory unavailable")?;
        let dir = super::home_layout::home_canvas_dir(home, root);
        let dir = dir.canonicalize().map_err(|e| format!("home canvases directory unavailable: {e}"))?;
        let target = dir.join(rel);
        let canonical = target.canonicalize().map_err(|e| format!("canvas not found: {e}"))?;
        if !canonical.starts_with(&dir) {
            return Err("canvas path escapes the home canvases directory".to_owned());
        }
        let parent = canonical.parent().ok_or("canvas has no parent directory")?;
        return Ok(parent.join(".canvas.data.json"));
    }
    let target = redchats_code_core::resolve(root, Path::new(rel))
        .map_err(|e| e.to_string())?;
    let parent = target.path().parent().ok_or("canvas has no parent directory")?;
    Ok(parent.join(".canvas.data.json"))
}

fn read_canvas_data(root: &Path, rel: &str, home: bool, home_dir: Option<&Path>) -> Result<serde_json::Value, String> {
    let sidecar = canvas_data_sidecar(root, rel, home, home_dir)?;
    match std::fs::symlink_metadata(&sidecar) {
        Ok(meta) if meta.file_type().is_symlink() => return Err("canvas state sidecar must not be a symlink".to_owned()),
        Ok(meta) if !meta.is_file() => return Err("canvas state sidecar must be a regular file".to_owned()),
        Ok(meta) if meta.len() > 256 * 1024 => return Err("canvas state sidecar exceeds 256 KiB".to_owned()),
        Ok(_) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(serde_json::json!({})),
        Err(e) => return Err(format!("cannot read canvas state: {e}")),
    }
    let text = std::fs::read_to_string(&sidecar).map_err(|e| format!("cannot read canvas state: {e}"))?;
    let value: serde_json::Value = serde_json::from_str(&text).map_err(|e| format!("canvas state is not valid JSON: {e}"))?;
    if !value.is_object() {
        return Err("canvas state must be a JSON object".to_owned());
    }
    Ok(value)
}

fn write_canvas_data(
    root: &Path,
    rel: &str,
    home: bool,
    home_dir: Option<&Path>,
    data: &serde_json::Value,
) -> Result<(), String> {
    if !data.is_object() {
        return Err("canvas state must be a JSON object".to_owned());
    }
    let text = serde_json::to_string(data).map_err(|e| format!("canvas state cannot be encoded: {e}"))?;
    if text.len() > 256 * 1024 {
        return Err("canvas state exceeds 256 KiB".to_owned());
    }
    let sidecar = canvas_data_sidecar(root, rel, home, home_dir)?;
    if let Ok(meta) = std::fs::symlink_metadata(&sidecar)
        && meta.file_type().is_symlink()
    {
        return Err("canvas state sidecar must not be a symlink".to_owned());
    }
    let parent = sidecar.parent().ok_or("canvas state has no parent directory")?;
    let temp = parent.join(format!(".canvas.data.json.tmp-{}", std::process::id()));
    std::fs::write(&temp, text.as_bytes()).map_err(|e| format!("cannot write canvas state: {e}"))?;
    std::fs::rename(&temp, &sidecar).map_err(|e| {
        let _ = std::fs::remove_file(&temp);
        format!("cannot store canvas state: {e}")
    })
}

/// Read persisted `useCanvasState` values for one canvas
/// (`.canvas.data.json` sidecar; `{}` when none exists yet).
#[tauri::command]
pub fn agent_canvas_data_read(
    app: tauri::AppHandle,
    root: String,
    path: String,
    home: bool,
) -> Result<serde_json::Value, String> {
    use tauri::Manager;
    let root = validate_root_dir(Path::new(&root))?;
    let home_dir = app.path().home_dir().ok();
    read_canvas_data(&root, &path, home, home_dir.as_deref())
}

/// Persist `useCanvasState` values for one canvas (atomic rename).
#[tauri::command]
pub fn agent_canvas_data_write(
    app: tauri::AppHandle,
    root: String,
    path: String,
    home: bool,
    data: serde_json::Value,
) -> Result<(), String> {
    use tauri::Manager;
    let root = validate_root_dir(Path::new(&root))?;
    let home_dir = app.path().home_dir().ok();
    write_canvas_data(&root, &path, home, home_dir.as_deref(), &data)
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

    #[test]
    fn canvas_data_sidecar_round_trips_and_fences() {
        let dir = TestDir::new("data-sidecar");
        dir.write("canvases/board.canvas.tsx", "export default function Board() { return null; }");
        // Missing sidecar reads as an empty object.
        assert_eq!(
            read_canvas_data(&dir.0, "canvases/board.canvas.tsx", false, None).expect("read empty"),
            serde_json::json!({})
        );
        write_canvas_data(
            &dir.0,
            "canvases/board.canvas.tsx",
            false,
            None,
            &serde_json::json!({ "count": 3 }),
        )
        .expect("write state");
        assert!(dir.0.join("canvases/.canvas.data.json").is_file());
        assert_eq!(
            read_canvas_data(&dir.0, "canvases/board.canvas.tsx", false, None).expect("read back"),
            serde_json::json!({ "count": 3 })
        );
        // Traversal and non-canvas files are refused; non-object state too.
        assert!(read_canvas_data(&dir.0, "../outside.canvas.tsx", false, None).is_err());
        assert!(read_canvas_data(&dir.0, "canvases/board.ts", false, None).is_err());
        assert!(write_canvas_data(&dir.0, "canvases/board.canvas.tsx", false, None, &serde_json::json!([1])).is_err());
    }
}
