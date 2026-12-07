//! F0-T6 / RP-M9 replay driver: the three hand-authored d3 code-tools
//! scenarios replayed through the F1 host modules below the Tauri
//! seam (begin run -> prepare/execute tickets -> journal adapters).
//! Fixtures live in `tests/fixtures/code-tools/<scenario>/`
//! (`workspace/` seeds, hand-authored `workspace.expected/` oracles
//! automation never rewrites, `results.expected.json`,
//! `journal.expected.json`, `snapshot.yml` stamp). Replay is
//! read-only: this driver only compares, never writes fixtures.
//! Normalisation: temp root -> `{{root}}` (expected files contain no
//! absolute paths — guarded); everything else byte-exact. F11
//! extends this harness; it does not create it.
//!
//! RP-A12 provenance: synthetic + hand-authored only (stamp: RP-A12
//! v1, 2026-12-06, F1 owner); temp dirs only, no network, no live
//! model, no Tauri app. A green run proves host plumbing, never live
//! model behaviour.

#[allow(dead_code)]
mod common;

use common::{
    ACCOUNT, TempProject, code_tools_fixtures_dir, copy_tree, normalize_root, tree_files,
};
use redchats_code_core::policy::{AgentMode, Decision};
use redchats_desktop_tauri_lib::code::checks::programs::Catalog;
use redchats_desktop_tauri_lib::code::execution::tools::UnavailableCheckSandbox;
use redchats_desktop_tauri_lib::code::execution::{begin_at, end_at, execute_at, prepare_at};
use redchats_desktop_tauri_lib::code::files::{apply_at, changes_at, undo_at};
use redchats_desktop_tauri_lib::code::state::CodeState;
use serde_json::{Value, json};
use std::fs;
use std::path::Path;
use std::sync::Arc;

const SCENARIOS: [&str; 3] = [
    "write-apply-undo",
    "stale-proposal-conflict",
    "escape-and-oversize-rejected",
];

fn read_fixture(dir: &Path, name: &str) -> String {
    let path = dir.join(name);
    fs::read_to_string(&path)
        .unwrap_or_else(|error| panic!("fixture {} unreadable: {error}", path.display()))
}

fn step_content(step: &Value) -> Option<String> {
    if let Some(bytes) = step["oversizeBytes"].as_u64() {
        return Some("x".repeat(bytes as usize));
    }
    step["content"].as_str().map(str::to_owned)
}

/// Fixture guards (d3): presence of seed/oracle/goldens, RP-A12 stamp,
/// and no unnormalised absolute temp/workspace paths in goldens.
fn guard_fixture(name: &str, dir: &Path) {
    for required in [
        "scenario.json",
        "snapshot.yml",
        "results.expected.json",
        "journal.expected.json",
    ] {
        assert!(
            dir.join(required).exists(),
            "{name}: missing fixture {required}"
        );
    }
    for required_dir in ["workspace", "workspace.expected"] {
        assert!(
            dir.join(required_dir).is_dir(),
            "{name}: missing fixture dir {required_dir}"
        );
    }
    let snapshot = read_fixture(dir, "snapshot.yml");
    assert!(
        snapshot.contains("RP-A12") && snapshot.contains("synthetic"),
        "{name}: snapshot.yml must carry the RP-A12 synthetic stamp"
    );
    let workspace = common::workspace_root();
    let workspace_text = workspace.to_string_lossy();
    for golden in [
        "results.expected.json",
        "journal.expected.json",
        "scenario.json",
    ] {
        let text = read_fixture(dir, golden);
        assert!(
            !text.contains("/tmp/") && !text.contains(&*workspace_text),
            "{name}: {golden} contains an unnormalised absolute path"
        );
    }
}

struct Driver {
    state: CodeState,
    temp: TempProject,
    catalog: Catalog,
    run_id: String,
    last_id: Option<String>,
    last_revision: u64,
    consumed: Vec<Value>,
    results: Vec<Value>,
}

impl Driver {
    fn new(name: &str, dir: &Path) -> Self {
        let temp = TempProject::new(name);
        copy_tree(&dir.join("workspace"), &temp.root);
        let state = CodeState::with_parts(
            Arc::new(UnavailableCheckSandbox),
            Some(temp.journal_dir.clone()),
        );
        let begin = begin_at(&state, ACCOUNT, AgentMode::Build, None, &temp.root)
            .expect("replay begin_run");
        Self {
            state,
            temp,
            catalog: Catalog::default(),
            run_id: begin.run_id,
            last_id: None,
            last_revision: 0,
            consumed: Vec::new(),
            results: Vec::new(),
        }
    }

    fn prepare_stage(
        &self,
        step: &Value,
    ) -> Result<redchats_desktop_tauri_lib::code::protocol::PrepareResult, String> {
        prepare_at(
            &self.state,
            &self.catalog,
            step["callId"].as_str().unwrap(),
            "stage_document",
            &json!({"path": step["path"], "content": step_content(step)}),
        )
    }

    fn execute_once(
        &self,
        ticket_id: &str,
    ) -> redchats_desktop_tauri_lib::code::protocol::ToolResult {
        execute_at(
            &self.state,
            &self.temp.journal_dir,
            &self.catalog,
            ticket_id,
            Some(Decision::Once),
            None,
        )
        .expect("replay execute ticket")
    }

    fn last(&self) -> (String, u64) {
        (
            self.last_id.clone().expect("step needs a prior stage"),
            self.last_revision,
        )
    }

    fn run_step(&mut self, step: &Value) {
        let kind = step["kind"]
            .as_str()
            .unwrap_or_else(|| panic!("step without kind: {step}"));
        self.consumed
            .push(json!({"kind": kind, "callId": step["callId"].clone()}));
        match kind {
            "stage" => {
                let prepared = self.prepare_stage(step).expect("stage prepare");
                let done = self.execute_once(&prepared.ticket_id);
                assert!(done.ok, "stage execute failed: {:?}", done.error);
                let output = done.output.unwrap();
                self.last_id = Some(output["id"].as_str().unwrap().to_owned());
                self.last_revision = output["revision"].as_u64().unwrap();
                self.results.push(json!({
                    "kind": "stage", "callId": step["callId"], "tool": "stage_document",
                    "ok": true, "outcome": output["outcome"]
                }));
            }
            "stageExpectPrepareError" => {
                let needle = step["errorContains"].as_str().unwrap();
                let error = self
                    .prepare_stage(step)
                    .err()
                    .unwrap_or_else(|| panic!("{kind} unexpectedly prepared: {step}"));
                assert!(
                    error.contains(needle),
                    "{kind} error {error:?} lacks {needle:?}"
                );
                self.results.push(json!({
                    "kind": kind, "callId": step["callId"], "tool": "stage_document",
                    "ok": false, "stage": "prepare", "errorContains": needle
                }));
            }
            "stageExpectToolError" => {
                let needle = step["errorContains"].as_str().unwrap();
                let prepared = self.prepare_stage(step).expect("tool-error prepare");
                let done = self.execute_once(&prepared.ticket_id);
                assert!(!done.ok, "{kind} unexpectedly succeeded");
                let error = done.error.unwrap();
                assert!(
                    error.contains(needle),
                    "{kind} error {error:?} lacks {needle:?}"
                );
                self.results.push(json!({
                    "kind": kind, "callId": step["callId"], "tool": "stage_document",
                    "ok": false, "stage": "execute", "errorContains": needle
                }));
            }
            "apply" => {
                let (id, revision) = self.last();
                let applied = self
                    .state
                    .with_journal(ACCOUNT, &self.temp.root, &self.temp.journal_dir, |handle| {
                        apply_at(&self.temp.root, handle, &id, revision)
                    })
                    .unwrap();
                assert_eq!(applied.phase, "applied");
                self.results
                    .push(json!({"kind": "apply", "ok": true, "phase": "applied"}));
            }
            "applyExpectConflict" => {
                let (id, revision) = self.last();
                let error = self
                    .state
                    .with_journal(ACCOUNT, &self.temp.root, &self.temp.journal_dir, |handle| {
                        apply_at(&self.temp.root, handle, &id, revision)
                    })
                    .unwrap_err();
                assert!(
                    error.contains("conflicts with disk"),
                    "conflict error: {error}"
                );
                self.results.push(json!({
                    "kind": "applyExpectConflict", "ok": false,
                    "errorContains": "conflicts with disk"
                }));
            }
            "undo" => {
                let (id, revision) = self.last();
                self.state
                    .with_journal(ACCOUNT, &self.temp.root, &self.temp.journal_dir, |handle| {
                        undo_at(&self.temp.root, handle, &id, revision)
                    })
                    .unwrap();
                self.results.push(json!({"kind": "undo", "ok": true}));
            }
            "mutate" => {
                // External disk edit, deliberately bypassing the fence.
                let path = step["path"].as_str().unwrap();
                let content = step_content(step).unwrap_or_default();
                self.temp.write(path, content.as_bytes());
                self.results
                    .push(json!({"kind": "mutate", "path": path, "ok": true}));
            }
            "changesExpectVerdict" => {
                let payload = self
                    .state
                    .with_journal(ACCOUNT, &self.temp.root, &self.temp.journal_dir, |handle| {
                        changes_at(ACCOUNT, &self.temp.root, handle)
                    })
                    .unwrap();
                let verdict = serde_json::to_value(payload.verdicts[0].verdict).unwrap();
                assert_eq!(verdict, json!(step["verdict"]), "verdict golden mismatch");
                self.results.push(json!({
                    "kind": "changesExpectVerdict", "verdict": verdict,
                    "records": payload.records.len()
                }));
            }
            other => panic!("unknown replay step kind {other:?} in {step}"),
        }
    }
}

fn run_scenario(name: &str) {
    let dir = code_tools_fixtures_dir().join(name);
    guard_fixture(name, &dir);
    let scenario: Value = serde_json::from_str(&read_fixture(&dir, "scenario.json")).unwrap();
    assert_eq!(
        scenario["provenance"], "synthetic+hand-authored",
        "{name} provenance"
    );
    assert!(
        scenario["stamp"].as_str().unwrap().contains("RP-A12"),
        "{name}: scenario stamp must carry RP-A12"
    );
    let steps = scenario["steps"].as_array().unwrap().clone();
    // Consumption projection, built independently of execution.
    let expected_consumption: Vec<Value> = steps
        .iter()
        .map(|step| json!({"kind": step["kind"], "callId": step["callId"].clone()}))
        .collect();

    let mut driver = Driver::new(name, &dir);
    for step in &steps {
        driver.run_step(step);
    }
    let ended = end_at(&driver.state, &driver.run_id).unwrap();
    assert!(ended.ended, "{name}: replay run must end");

    assert_eq!(
        driver.consumed, expected_consumption,
        "{name}: every scripted call exactly once, in order (assertConsumed)"
    );

    let expected_results: Value =
        serde_json::from_str(&read_fixture(&dir, "results.expected.json")).unwrap();
    assert_eq!(
        Value::Array(driver.results.clone()),
        expected_results,
        "{name}: normalised results mismatch\nactual: {}",
        serde_json::to_string_pretty(&driver.results).unwrap()
    );

    let actual_tree = tree_files(&driver.temp.root);
    let expected_tree = tree_files(&dir.join("workspace.expected"));
    assert_eq!(
        actual_tree, expected_tree,
        "{name}: workspace tree mismatch against hand-authored oracle"
    );

    // A missing journal file is the empty journal (`JournalHandle::open`
    // semantics); normalise before comparing to the golden.
    let journal_path = driver.temp.journal_file();
    let actual_journal: Value = if journal_path.exists() {
        let text = normalize_root(
            &fs::read_to_string(&journal_path).unwrap(),
            &driver.temp.root,
        );
        serde_json::from_str(&text).unwrap()
    } else {
        json!({"version": 1, "edits": []})
    };
    let expected_journal: Value =
        serde_json::from_str(&read_fixture(&dir, "journal.expected.json")).unwrap();
    assert_eq!(
        actual_journal, expected_journal,
        "{name}: journal golden mismatch"
    );
}

#[test]
fn fixture_dirs_are_exactly_the_three_scenarios() {
    let root = code_tools_fixtures_dir();
    let mut names: Vec<String> = fs::read_dir(&root)
        .unwrap_or_else(|error| panic!("fixture root {} unreadable: {error}", root.display()))
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    let mut expected: Vec<String> = SCENARIOS.iter().map(|s| (*s).to_owned()).collect();
    expected.sort();
    assert_eq!(
        names, expected,
        "orphan or missing replay fixture dirs fail loudly"
    );
}

#[test]
fn replay_write_apply_undo() {
    run_scenario("write-apply-undo");
}

#[test]
fn replay_stale_proposal_conflict() {
    run_scenario("stale-proposal-conflict");
}

#[test]
fn replay_escape_and_oversize_rejected() {
    run_scenario("escape-and-oversize-rejected");
}
