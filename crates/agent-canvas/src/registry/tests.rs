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
