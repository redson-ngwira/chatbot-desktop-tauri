use super::marketplaces::marketplace_list_inner;
use super::*;
use std::sync::atomic::{AtomicU64, Ordering};

fn temp(tag: &str) -> PathBuf {
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, Ordering::Relaxed);
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos()).unwrap_or(0);
    let path = std::env::temp_dir().join(format!("redchats-plugins-{tag}-{}-{nanos}-{n}", std::process::id()));
    fs::create_dir_all(&path).expect("temp dir");
    path
}

fn write_plugin(dir: &Path, manifest_rel: &str, body: &str) {
    fs::create_dir_all(dir.join(manifest_rel).parent().expect("parent")).unwrap();
    fs::write(dir.join(manifest_rel), body).unwrap();
}

#[test]
fn list_reads_local_and_cache_plugins_with_components() {
    let root = temp("root");
    let home = temp("home");
    let local = home.join(".redchats/plugins/local/code-review");
    write_plugin(&local, ".cursor-plugin/plugin.json", r#"{"name":"code-review","displayName":"Code Review","version":"1.0.1","author":{"name":"Anthropic"},"description":"Review PRs"}"#);
    fs::create_dir_all(local.join("skills/review")).unwrap();
    fs::write(local.join("skills/review/SKILL.md"), "x").unwrap();
    fs::create_dir_all(local.join("commands")).unwrap();
    fs::write(local.join("commands/review-pr.md"), "x").unwrap();
    let cache = home.join(".redchats/plugins/cache/team-market/figma/abc123");
    write_plugin(&cache, "plugin.json", r#"{"name":"figma","version":"2.0.0","author":{"name":"Figma"}}"#);
    let listed = plugin_list_inner(&root, Some(&home));
    let names: Vec<&str> = listed.iter().map(|p| p.name.as_str()).collect();
    assert!(names.contains(&"code-review"), "{names:?}");
    assert!(names.contains(&"figma"), "{names:?}");
    let review = listed.iter().find(|p| p.name == "code-review").unwrap();
    assert_eq!(review.publisher, "Anthropic");
    assert_eq!(review.version, "1.0.1");
    assert_eq!(review.components.skills, ["review"]);
    assert_eq!(review.components.commands, ["review-pr"]);
    fs::remove_dir_all(&root).ok();
    fs::remove_dir_all(&home).ok();
}

#[test]
fn marketplace_parse_and_install_copy() {
    let home = temp("home");
    let root = temp("root");
    let market = home.join(".redchats/plugins/marketplaces/team-one");
    write_plugin(&market, ".cursor-plugin/marketplace.json", r#"{"name":"team-one","plugins":[{"name":"demo","description":"Demo plugin","version":"0.1.0","source":"./plugins/demo"}]}"#);
    let plugin = market.join("plugins/demo");
    write_plugin(&plugin, ".cursor-plugin/plugin.json", r#"{"name":"demo","author":{"name":"Redson Ngwira"}}"#);
    fs::create_dir_all(plugin.join("agents")).unwrap();
    fs::write(plugin.join("agents/helper.md"), "body").unwrap();
    let markets = marketplace_list_inner(&root, Some(&home));
    assert_eq!(markets.len(), 1);
    assert_eq!(markets[0].plugins[0].name, "demo");
    assert_eq!(markets[0].plugins[0].source, "./plugins/demo");
    let installed = install_copy(&plugin, &home, &root, "user").expect("install copy");
    assert_eq!(installed.name, "demo");
    assert_eq!(installed.publisher, "Redson Ngwira");
    assert_eq!(installed.components.agents, ["helper"]);
    assert!(home.join(".redchats/plugins/local/demo/.cursor-plugin/plugin.json").is_file());
    assert!(install_copy(&plugin, &home, &root, "user").is_err());
    fs::remove_dir_all(&home).ok();
    fs::remove_dir_all(&root).ok();
}
