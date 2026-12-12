//! Chat/session item DTOs.
//!
//! Lifted (renamed) from our existing host DTOs in
//! `src-tauri/src/agent/protocol.rs`, which mirror the frontend contract
//! in `src/code-mode/app/data.ts` (`ChatMessage`, `SessionItem`,
//! `DiffLine`, `ChangedFile`, and the `models()` return shape). Field
//! names serialize camelCase; message kinds serialize kebab-case
//! (`files-changed`, ...); optional fields are skipped when absent.
//! The wire forms are byte-identical to the host DTOs they replace.
//!
//! The transcript records in `bridge/shapes/session.ts` (`Turn`,
//! `ToolCall`, `TurnTrace`) are session-storage records, not chat
//! items; they land with the session persistence wave rather than as
//! a partial copy here.

use serde::{Deserialize, Serialize};

/// Tauri event carrying streaming agent updates to the webview.
pub const AGENT_EVENT: &str = "agent://event";
/// File-watcher event (frontend `bridge/ports/files.ts` listens for it).
pub const FILES_CHANGED_EVENT: &str = "code:files-changed";

/// One sidebar session row (frontend `SessionItem`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionItem {
    pub id: String,
    pub title: String,
    pub updated_label: String,
    /// Frontend union `'running' | 'done' | 'waiting'`, carried as a
    /// plain string exactly as the host DTO did.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub unread: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub pinned: bool,
    /// Canonical workspace root this session belongs to, when it was
    /// created (or first sent) inside a folder. Absent for legacy /
    /// rootless ("No Repo") sessions; the sidebar groups by it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub root: Option<String>,
}

/// One diff row (frontend `DiffLine`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffLine {
    pub kind: DiffLineKind,
    pub text: String,
    /// Gutter number (old side for `del` rows).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub old_no: Option<u64>,
    /// Gutter number (new side for `add`/`ctx` rows).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub new_no: Option<u64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiffLineKind {
    Add,
    Del,
    Ctx,
}

/// One file touched by a turn (frontend `ChangedFile`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangedFile {
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stat: Option<String>,
}

/// One plan to-do inside a `Build` progress header; `status` is
/// pending | in-progress | completed (host todo tool vocabulary).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildTodo {
    pub text: String,
    pub status: String,
}

/// One chat message (frontend `ChatMessage` union).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum Message {
    User {
        id: String,
        text: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        mode: Option<String>,
    },
    Assistant {
        id: String,
        text: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        thought_label: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        thought_body: Option<String>,
        /// e.g. "1m 9s" — rendered as the "Worked for …" row.
        #[serde(skip_serializing_if = "Option::is_none")]
        worked_label: Option<String>,
    },
    Tool {
        id: String,
        verb: String,
        target: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        stat: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        detail: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        diff: Option<Vec<DiffLine>>,
        #[serde(skip_serializing_if = "Option::is_none")]
        files: Option<Vec<String>>,
        /// Additive (2026-12-09): identity of the originating tool
        /// call — provider/server call id, tool name, and arguments
        /// JSON exactly as requested — so the gateway can rebuild an
        /// `POST /api/agent/turn` transcript (`calls` echo + matching
        /// `toolId` results). Absent on legacy rows; display fields
        /// above are unchanged and `name` here is the *original*
        /// server/tool name, never a host translation.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        call_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        name: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        args_json: Option<String>,
    },
    Plan {
        id: String,
        title: String,
        summary: String,
    },
    /// Model-proposed mode switch (Cursor `SwitchMode` tool card):
    /// `state` is proposed → switched/skipped once the user (or the
    /// countdown) decides; `reason` is the model's explanation.
    ModeSwitch {
        id: String,
        state: String,
        reason: String,
        target: String,
    },
    /// Plan-build progress header: appended when a plan Build starts
    /// and updated in place by the host `todo_write` tool.
    Build {
        id: String,
        plan_id: String,
        title: String,
        todos: Vec<BuildTodo>,
    },
    FilesChanged {
        id: String,
        files: Vec<ChangedFile>,
    },
    CanvasArtifact {
        id: String,
        title: String,
        file: String,
    },
    BrowserArtifact {
        id: String,
        title: String,
        url: String,
    },
}

impl Message {
    pub fn id(&self) -> &str {
        match self {
            Self::User { id, .. }
            | Self::Assistant { id, .. }
            | Self::Tool { id, .. }
            | Self::Plan { id, .. }
            | Self::ModeSwitch { id, .. }
            | Self::Build { id, .. }
            | Self::FilesChanged { id, .. }
            | Self::CanvasArtifact { id, .. }
            | Self::BrowserArtifact { id, .. } => id,
        }
    }
}

/// One model offered by `CodeDataSource::models()` (frontend shape).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    pub id: String,
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub facts: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unavailable: Option<String>,
}

/// Streaming update pushed over [`AGENT_EVENT`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum AgentEvent {
    /// A completed message landed in the thread.
    Message {
        session_id: String,
        message: Message,
    },
    /// Incremental assistant text for the in-flight message.
    AssistantDelta {
        session_id: String,
        message_id: String,
        text: String,
    },
    /// A tool call started/finished (mirrors the tool row payload).
    ToolUpdate {
        session_id: String,
        message: Message,
    },
    /// The turn finished (worked duration label included when known).
    TurnDone {
        session_id: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        worked_label: Option<String>,
    },
    /// The turn failed; the frontend renders the error row.
    TurnError { session_id: String, message: String },
    /// Session metadata changed (pin/title/unread/archive).
    SessionUpdated { session_id: String },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn user_message_exact_json() {
        let msg = Message::User {
            mode: None,
            id: "m1".into(),
            text: "hi".into(),
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert_eq!(json, r#"{"kind":"user","id":"m1","text":"hi"}"#);
        assert_eq!(serde_json::from_str::<Message>(&json).unwrap(), msg);
    }

    #[test]
    fn files_changed_kebab_kind_camel_case_fields() {
        let msg = Message::FilesChanged {
            id: "m1".into(),
            files: vec![ChangedFile {
                path: "a.py".into(),
                stat: Some("+1".into()),
            }],
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert_eq!(
            json,
            r#"{"kind":"files-changed","id":"m1","files":[{"path":"a.py","stat":"+1"}]}"#
        );
        // camelCase field spellings on nested rows (oldNo/newNo).
        let line = DiffLine {
            kind: DiffLineKind::Add,
            text: "x".into(),
            old_no: None,
            new_no: Some(2),
        };
        let json = serde_json::to_string(&line).unwrap();
        assert_eq!(json, r#"{"kind":"add","text":"x","newNo":2}"#);
    }

    #[test]
    fn assistant_optional_fields_omitted_when_none() {
        let msg = Message::Assistant {
            id: "a1".into(),
            text: "hi".into(),
            thought_label: None,
            thought_body: None,
            worked_label: None,
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert_eq!(json, r#"{"kind":"assistant","id":"a1","text":"hi"}"#);
        assert_eq!(msg.id(), "a1");
    }

    #[test]
    fn session_item_flags_omitted_when_false() {
        let item = SessionItem {
            id: "s1".into(),
            title: "New chat".into(),
            updated_label: "now".into(),
            status: None,
            unread: false,
            pinned: false,
            root: None,
        };
        let json = serde_json::to_string(&item).unwrap();
        assert_eq!(
            json,
            r#"{"id":"s1","title":"New chat","updatedLabel":"now"}"#
        );
        assert_eq!(serde_json::from_str::<SessionItem>(&json).unwrap(), item);
    }

    #[test]
    fn session_item_root_serializes_camel_case_and_is_optional() {
        let mut item = SessionItem {
            id: "s1".into(),
            title: "New chat".into(),
            updated_label: "now".into(),
            status: None,
            unread: false,
            pinned: false,
            root: Some("/work/cke".into()),
        };
        let json = serde_json::to_string(&item).unwrap();
        assert_eq!(
            json,
            r#"{"id":"s1","title":"New chat","updatedLabel":"now","root":"/work/cke"}"#
        );
        assert_eq!(serde_json::from_str::<SessionItem>(&json).unwrap(), item);
        // Pre-root payloads (no `root` key) still parse, as rootless.
        let legacy: SessionItem =
            serde_json::from_str(r#"{"id":"old","title":"Old","updatedLabel":"1h"}"#).unwrap();
        assert_eq!(legacy.root, None);
        item.root = None;
        assert_eq!(
            serde_json::from_str::<SessionItem>(&json)
                .unwrap()
                .root
                .as_deref(),
            Some("/work/cke")
        );
    }

    #[test]
    fn tool_call_fields_serialize_camel_case_and_legacy_rows_load() {
        let msg = Message::Tool {
            id: "t1".into(),
            verb: "Ran".into(),
            target: "cargo test".into(),
            stat: Some("done".into()),
            detail: Some("ok".into()),
            diff: None,
            files: None,
            call_id: Some("call-1-1".into()),
            name: Some("run_command".into()),
            args_json: Some(r#"{"program":"cargo","args":["test"]}"#.into()),
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains(r#""callId":"call-1-1""#), "{json}");
        assert!(json.contains(r#""name":"run_command""#), "{json}");
        assert!(
            json.contains(r#""argsJson":"{\"program\":\"cargo\""#),
            "{json}"
        );
        assert_eq!(serde_json::from_str::<Message>(&json).unwrap(), msg);
        // Pre-field payloads (no call identity keys) still parse, None.
        let legacy: Message =
            serde_json::from_str(r#"{"kind":"tool","id":"t0","verb":"Read","target":"a.rs"}"#)
                .unwrap();
        match legacy {
            Message::Tool {
                call_id,
                name,
                args_json,
                ..
            } => {
                assert_eq!((call_id, name, args_json), (None, None, None));
            }
            other => panic!("expected tool, got {other:?}"),
        }
        // Absent fields stay absent on the wire.
        let bare = Message::Tool {
            id: "t2".into(),
            verb: "Read".into(),
            target: "a.rs".into(),
            stat: None,
            detail: None,
            diff: None,
            files: None,
            call_id: None,
            name: None,
            args_json: None,
        };
        let json = serde_json::to_string(&bare).unwrap();
        assert!(
            !json.contains("callId") && !json.contains("argsJson"),
            "{json}"
        );
    }

    #[test]
    fn event_tags_are_kebab() {
        let ev = AgentEvent::TurnDone {
            session_id: "s1".into(),
            worked_label: Some("1m 9s".into()),
        };
        let json = serde_json::to_string(&ev).unwrap();
        assert!(json.contains("\"type\":\"turn-done\""), "{json}");
        assert!(json.contains("\"workedLabel\":\"1m 9s\""), "{json}");
    }
}
