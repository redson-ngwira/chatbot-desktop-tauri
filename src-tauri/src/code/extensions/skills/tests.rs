//! Skills registry tests (RP-U1): discovery precedence, named
//! refusals, policy-gated loads, retire-loudly.

use super::*;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

fn temp(tag: &str) -> PathBuf {
    static N: AtomicU64 = AtomicU64::new(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-skills-{tag}-{}-{}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn write_skill(root: &Path, name: &str, text: &str) {
    let dir = root.join(name);
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join(SKILL_FILE), text).unwrap();
}

fn fixture(tag: &str) -> (PathBuf, SkillRoots) {
    let base = temp(tag);
    let roots = SkillRoots {
        project: base.join("project"),
        user: base.join("user"),
        bundled: base.join("bundled"),
    };
    for r in [&roots.project, &roots.user, &roots.bundled] {
        fs::create_dir_all(r).unwrap();
    }
    (base, roots)
}

#[test]
fn three_root_discovery_precedence_and_named_refusal() {
    let (base, roots) = fixture("roots");
    write_skill(
        &roots.bundled,
        "shared",
        "---\nname: shared\ndescription: bundled copy\n---\nB\n",
    );
    write_skill(
        &roots.user,
        "shared",
        "---\nname: shared\ndescription: user copy\n---\nU\n",
    );
    write_skill(
        &roots.project,
        "shared",
        "---\nname: shared\ndescription: project copy\n---\nP\n",
    );
    write_skill(
        &roots.project,
        "broken",
        "---\nname: broken\n---\nno description\n",
    );
    let found = discover_at(&roots);
    assert_eq!(
        found.skills.len(),
        1,
        "later scopes win: {:?}",
        found.skills
    );
    assert_eq!(found.skills[0].description, "project copy");
    assert_eq!(found.skills[0].scope, SkillScope::Project);
    assert!(
        found
            .refused
            .iter()
            .any(|r| r.contains("broken") && r.contains("description")),
        "{:?}",
        found.refused
    );
    let _ = fs::remove_dir_all(&base);
}

#[test]
fn listed_is_not_loadable_and_body_is_reread_per_load() {
    let (base, roots) = fixture("load");
    write_skill(
        &roots.project,
        "quiet",
        "---\nname: quiet\ndescription: model-hidden\nmodel-invocable: false\nuser-invocable: true\n---\nbody v1\n",
    );
    let found = discover_at(&roots);
    let summary = &found.skills[0];
    assert!(!summary.policy.model_invocable, "still listed");
    assert!(
        load_body(summary, Invoker::Model).is_err(),
        "model load refused"
    );
    assert_eq!(load_body(summary, Invoker::User).unwrap().body, "body v1\n");
    write_skill(
        &roots.project,
        "quiet",
        "---\nname: quiet\ndescription: model-hidden\nmodel-invocable: false\nuser-invocable: true\n---\nbody v2\n",
    );
    assert_eq!(
        load_body(summary, Invoker::User).unwrap().body,
        "body v2\n",
        "re-read, never cached"
    );
    let _ = fs::remove_dir_all(&base);
}

#[test]
fn removal_and_non_invocable_retire_loudly() {
    let (base, roots) = fixture("retire");
    write_skill(
        &roots.project,
        "gone",
        "---\nname: gone\ndescription: will vanish\n---\nG\n",
    );
    write_skill(
        &roots.project,
        "dead",
        "---\nname: dead\ndescription: will lock\n---\nD\n",
    );
    let before = discover_at(&roots).skills;
    fs::remove_dir_all(roots.project.join("gone")).unwrap();
    write_skill(
        &roots.project,
        "dead",
        "---\nname: dead\ndescription: will lock\nmodel-invocable: false\nuser-invocable: false\n---\nD\n",
    );
    let after = discover_at(&roots).skills;
    let retired = retire_loudly(&before, &after);
    assert_eq!(retired.len(), 2, "{retired:?}");
    assert!(
        retired
            .iter()
            .any(|r| r.name == "gone" && r.reason == RETIRED_REMOVED)
    );
    assert!(
        retired
            .iter()
            .any(|r| r.name == "dead" && r.reason == RETIRED_NON_INVOCABLE)
    );
    // Empty current catalogue still retires every previous name.
    assert_eq!(retire_loudly(&before, &[]).len(), 2);
    let _ = fs::remove_dir_all(&base);
}
