//! Discovery: parse and merge Cursor-style `hooks.json` configuration.

use std::collections::HashMap;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// One command hook entry (`{"command": "..."}`), as in Cursor's
/// `hooks.json`. Unknown sibling fields in the JSON object are ignored.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HookCommand {
    pub command: String,
}

/// Parsed `hooks.json`: a format `version` plus event name → commands.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct HookConfig {
    #[serde(default)]
    pub version: u64,
    #[serde(default)]
    pub hooks: HashMap<String, Vec<HookCommand>>,
}

/// Errors from parsing one hooks document or loading files from disk.
#[derive(Debug, thiserror::Error)]
pub enum DiscoveryError {
    /// JSON text (from [`parse_hooks_json`]) was not a hooks document.
    #[error("failed to parse hooks JSON: {0}")]
    Parse(#[from] serde_json::Error),
    /// JSON text read from `path` was not a hooks document.
    #[error("failed to parse hooks JSON at {path}: {source}")]
    ParseAtPath {
        path: PathBuf,
        #[source]
        source: serde_json::Error,
    },
    /// A hooks file that exists could not be read.
    #[error("failed to read hooks file {path}: {source}")]
    Read {
        path: PathBuf,
        #[source]
        source: io::Error,
    },
}

/// Lifecycle events a hook can subscribe to. `as_str()` spellings are
/// exactly Cursor's `hooks.json` keys.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum HookEvent {
    SessionStart,
    SessionEnd,
    BeforeSubmitPrompt,
    PreToolUse,
    PostToolUse,
    PostToolUseFailure,
    SubagentStart,
    SubagentStop,
    BeforeShellExecution,
    AfterShellExecution,
    BeforeMcpExecution,
    AfterMcpExecution,
    BeforeReadFile,
    AfterFileEdit,
    PreCompact,
    AfterAgentResponse,
    AfterAgentThought,
    Stop,
}

impl HookEvent {
    /// All known events, in declaration order.
    pub const ALL: [HookEvent; 18] = [
        HookEvent::SessionStart,
        HookEvent::SessionEnd,
        HookEvent::BeforeSubmitPrompt,
        HookEvent::PreToolUse,
        HookEvent::PostToolUse,
        HookEvent::PostToolUseFailure,
        HookEvent::SubagentStart,
        HookEvent::SubagentStop,
        HookEvent::BeforeShellExecution,
        HookEvent::AfterShellExecution,
        HookEvent::BeforeMcpExecution,
        HookEvent::AfterMcpExecution,
        HookEvent::BeforeReadFile,
        HookEvent::AfterFileEdit,
        HookEvent::PreCompact,
        HookEvent::AfterAgentResponse,
        HookEvent::AfterAgentThought,
        HookEvent::Stop,
    ];

    /// Exact `hooks.json` key spelling, e.g. `"beforeShellExecution"`.
    pub const fn as_str(self) -> &'static str {
        match self {
            HookEvent::SessionStart => "sessionStart",
            HookEvent::SessionEnd => "sessionEnd",
            HookEvent::BeforeSubmitPrompt => "beforeSubmitPrompt",
            HookEvent::PreToolUse => "preToolUse",
            HookEvent::PostToolUse => "postToolUse",
            HookEvent::PostToolUseFailure => "postToolUseFailure",
            HookEvent::SubagentStart => "subagentStart",
            HookEvent::SubagentStop => "subagentStop",
            HookEvent::BeforeShellExecution => "beforeShellExecution",
            HookEvent::AfterShellExecution => "afterShellExecution",
            HookEvent::BeforeMcpExecution => "beforeMCPExecution",
            HookEvent::AfterMcpExecution => "afterMCPExecution",
            HookEvent::BeforeReadFile => "beforeReadFile",
            HookEvent::AfterFileEdit => "afterFileEdit",
            HookEvent::PreCompact => "preCompact",
            HookEvent::AfterAgentResponse => "afterAgentResponse",
            HookEvent::AfterAgentThought => "afterAgentThought",
            HookEvent::Stop => "stop",
        }
    }

    /// Look up a known event by its `hooks.json` key spelling.
    pub fn from_name(name: &str) -> Option<HookEvent> {
        HookEvent::ALL
            .into_iter()
            .find(|event| event.as_str() == name)
    }
}

impl std::fmt::Display for HookEvent {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.as_str())
    }
}

/// Error returned by `HookEvent`'s `FromStr` for an unknown event name.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error("unknown hook event name: {0:?}")]
pub struct UnknownHookEvent(pub String);

impl std::str::FromStr for HookEvent {
    type Err = UnknownHookEvent;

    fn from_str(name: &str) -> Result<Self, UnknownHookEvent> {
        HookEvent::from_name(name).ok_or_else(|| UnknownHookEvent(name.to_owned()))
    }
}

impl HookConfig {
    /// Parse a `hooks.json` document from JSON text.
    pub fn parse(input: &str) -> Result<HookConfig, DiscoveryError> {
        parse_hooks_json(input)
    }

    /// Commands registered for a raw event name (empty if none).
    pub fn hooks_for(&self, event: &str) -> &[HookCommand] {
        self.hooks.get(event).map_or(&[], Vec::as_slice)
    }

    /// Commands registered for a typed event (empty if none).
    pub fn hooks_for_event(&self, event: HookEvent) -> &[HookCommand] {
        self.hooks_for(event.as_str())
    }

    /// Event names present in this config, sorted.
    pub fn events(&self) -> Vec<String> {
        let mut names: Vec<String> = self.hooks.keys().cloned().collect();
        names.sort();
        names
    }

    /// Merge `other` into `self`: per event, append commands not already
    /// present (identical `command` strings deduped, order preserved);
    /// `version` becomes the max of the two.
    pub fn merge(&mut self, other: HookConfig) {
        self.version = self.version.max(other.version);
        for (event, commands) in other.hooks {
            let entry = self.hooks.entry(event).or_default();
            for command in commands {
                if !entry.contains(&command) {
                    entry.push(command);
                }
            }
        }
    }
}

/// Parse a `hooks.json` document from JSON text.
pub fn parse_hooks_json(input: &str) -> Result<HookConfig, DiscoveryError> {
    serde_json::from_str(input).map_err(DiscoveryError::Parse)
}

/// Well-known search paths, in order: project first, then user home.
/// Pure: performs no filesystem access.
pub fn default_search_paths(project_root: &Path, home: &Path) -> Vec<PathBuf> {
    vec![
        project_root.join(".cursor").join("hooks.json"),
        home.join(".cursor").join("hooks.json"),
    ]
}

/// Load and merge every existing file in `paths`, in the given order.
///
/// Merge semantics: **append** — per event, commands from later files are
/// appended after earlier files' commands, with identical `command`
/// strings deduped (see [`HookConfig::merge`]); the resulting `version`
/// is the max across loaded files. Missing files are skipped; an
/// unreadable or malformed existing file is an `Err` naming its path.
pub fn load_from_paths(paths: &[PathBuf]) -> Result<HookConfig, DiscoveryError> {
    let mut merged = HookConfig::default();
    for path in paths {
        let text = match std::fs::read_to_string(path) {
            Ok(text) => text,
            Err(err) if err.kind() == io::ErrorKind::NotFound => continue,
            Err(source) => {
                return Err(DiscoveryError::Read {
                    path: path.clone(),
                    source,
                });
            }
        };
        let parsed: HookConfig =
            serde_json::from_str(&text).map_err(|source| DiscoveryError::ParseAtPath {
                path: path.clone(),
                source,
            })?;
        merged.merge(parsed);
    }
    Ok(merged)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(tag: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_nanos());
        let dir = std::env::temp_dir().join(format!(
            "redchats-hooks-discovery-{tag}-{}-{nanos}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).expect("create temp dir");
        dir
    }

    #[test]
    fn parses_full_event_fixture() {
        let fixture = r#"{
          "version": 1,
          "hooks": {
            "sessionStart": [{"command": "echo sessionStart"}],
            "sessionEnd": [{"command": "echo sessionEnd"}],
            "beforeSubmitPrompt": [{"command": "echo beforeSubmitPrompt"}],
            "preToolUse": [{"command": "echo preToolUse"}],
            "postToolUse": [{"command": "echo postToolUse"}],
            "postToolUseFailure": [{"command": "echo postToolUseFailure"}],
            "subagentStart": [{"command": "echo subagentStart"}],
            "subagentStop": [{"command": "echo subagentStop"}],
            "beforeShellExecution": [{"command": "echo beforeShellExecution"}],
            "afterShellExecution": [{"command": "echo afterShellExecution"}],
            "beforeMCPExecution": [{"command": "echo beforeMCPExecution"}],
            "afterMCPExecution": [{"command": "echo afterMCPExecution"}],
            "beforeReadFile": [{"command": "echo beforeReadFile"}],
            "afterFileEdit": [{"command": "echo afterFileEdit"}],
            "preCompact": [{"command": "echo preCompact"}],
            "afterAgentResponse": [{"command": "echo afterAgentResponse"}],
            "afterAgentThought": [{"command": "echo afterAgentThought"}],
            "stop": [{"command": "echo stop"}]
          }
        }"#;
        let config = parse_hooks_json(fixture).expect("fixture parses");
        assert_eq!(config.version, 1);
        assert_eq!(HookEvent::ALL.len(), 18);
        for event in HookEvent::ALL {
            let hooks = config.hooks_for_event(event);
            assert_eq!(hooks.len(), 1, "event {event}");
            assert_eq!(
                hooks[0].command,
                format!("echo {}", event.as_str()),
                "event {event}"
            );
            assert_eq!(
                HookEvent::from_name(event.as_str()),
                Some(event),
                "round-trip {event}"
            );
        }
        let mut expected: Vec<String> = HookEvent::ALL
            .iter()
            .map(|e| e.as_str().to_owned())
            .collect();
        expected.sort();
        assert_eq!(config.events(), expected);
        assert!(config.hooks_for("noSuchEvent").is_empty());
    }

    #[test]
    fn unknown_events_preserved_and_defaults_tolerated() {
        let config =
            parse_hooks_json(r#"{"version": 2, "hooks": {"futureEvent": [{"command": "x"}]}}"#)
                .expect("unknown event parses");
        assert_eq!(config.events(), ["futureEvent"]);
        assert_eq!(config.hooks_for("futureEvent")[0].command, "x");
        assert_eq!(HookEvent::from_name("futureEvent"), None);

        let empty = parse_hooks_json("{}").expect("empty doc parses");
        assert_eq!(empty.version, 0);
        assert!(empty.hooks.is_empty());
    }

    #[test]
    fn bad_json_is_typed_parse_error() {
        let err = parse_hooks_json("{not json").expect_err("must fail");
        assert!(matches!(err, DiscoveryError::Parse(_)));
        assert!(err.to_string().contains("failed to parse hooks JSON"));
    }

    #[test]
    fn default_search_paths_project_then_home() {
        let paths = default_search_paths(Path::new("/proj"), Path::new("/home/u"));
        assert_eq!(
            paths,
            [
                PathBuf::from("/proj/.cursor/hooks.json"),
                PathBuf::from("/home/u/.cursor/hooks.json"),
            ]
        );
    }

    #[test]
    fn load_from_paths_appends_dedupes_and_skips_missing() {
        let dir = temp_dir("merge");
        let first = dir.join("a.json");
        let second = dir.join("b.json");
        let missing = dir.join("missing.json");
        std::fs::write(
            &first,
            r#"{"version": 1, "hooks": {"preToolUse": [{"command": "one"}, {"command": "two"}]}}"#,
        )
        .expect("write first");
        std::fs::write(
            &second,
            r#"{"version": 3, "hooks": {"preToolUse": [{"command": "two"}, {"command": "three"}], "stop": [{"command": "bye"}]}}"#,
        )
        .expect("write second");

        let config = load_from_paths(&[first, missing, second]).expect("merge loads");
        let commands: Vec<&str> = config
            .hooks_for_event(HookEvent::PreToolUse)
            .iter()
            .map(|c| c.command.as_str())
            .collect();
        assert_eq!(commands, ["one", "two", "three"], "append, deduped");
        assert_eq!(config.version, 3, "version is max across files");
        assert_eq!(config.hooks_for_event(HookEvent::Stop).len(), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn load_from_paths_bad_json_names_path() {
        let dir = temp_dir("bad");
        let bad = dir.join("hooks.json");
        std::fs::write(&bad, "{oops").expect("write bad file");
        let err = load_from_paths(std::slice::from_ref(&bad)).expect_err("must fail");
        assert!(matches!(err, DiscoveryError::ParseAtPath { .. }));
        assert!(
            err.to_string().contains(&bad.display().to_string()),
            "{err}"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn load_from_paths_all_missing_is_empty_config() {
        let config = load_from_paths(&[PathBuf::from("/definitely/not/here/hooks.json")])
            .expect("missing files skipped");
        assert_eq!(config, HookConfig::default());
    }
}
