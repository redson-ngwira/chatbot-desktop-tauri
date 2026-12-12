//! Shared DTOs + event names for the agent backend.
//!
//! Shapes mirror the frontend contract in `src/code-mode/app/data.ts`
//! (`ChatMessage`, `SessionItem`, `DiffLine`) and the bridge ports in
//! `src/code-mode/bridge/ports/`. Field names serialize camelCase;
//! message kinds serialize kebab-case (`files-changed`, ...).
//! Part agents extend this file only via the coordinator; feature
//! DTOs local to one folder live in that folder's module instead.

use serde::{Deserialize, Serialize};

/// Tauri event carrying streaming agent updates to the webview.
pub const AGENT_EVENT: &str = "agent://event";
/// File-watcher event (frontend `bridge/ports/files.ts` listens for it).
pub const FILES_CHANGED_EVENT: &str = "code:files-changed";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionDto {
    pub id: String,
    pub title: String,
    pub updated_label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub unread: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub pinned: bool,
    /// Canonical workspace root (mirrors `redchats-protocol` SessionItem).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub root: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffLineDto {
    pub kind: DiffLineKind,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub old_no: Option<u64>,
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

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangedFileDto {
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stat: Option<String>,
}

/// One chat message, mirroring the frontend `ChatMessage` union.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum MessageDto {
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
        diff: Option<Vec<DiffLineDto>>,
        #[serde(skip_serializing_if = "Option::is_none")]
        files: Option<Vec<String>>,
        /// Additive (2026-12-09): originating call identity
        /// (`callId`/`name`/`argsJson`), mirroring
        /// `redchats-protocol`'s Tool fields for `/api/agent/turn`
        /// transcript rebuilds. Absent on legacy rows.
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
    ModeSwitch {
        id: String,
        state: String,
        reason: String,
        target: String,
    },
    Build {
        id: String,
        plan_id: String,
        title: String,
        todos: Vec<BuildTodoDto>,
    },
    FilesChanged {
        id: String,
        files: Vec<ChangedFileDto>,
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

impl MessageDto {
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

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildTodoDto {
    pub text: String,
    pub status: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelDto {
    pub id: String,
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub facts: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unavailable: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpServerDto {
    pub name: String,
    pub kind: String,
    /// connected | needs-auth | error
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tools_enabled: Option<u64>,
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
        message: MessageDto,
    },
    /// Incremental assistant text for the in-flight message.
    AssistantDelta {
        session_id: String,
        message_id: String,
        text: String,
    },
    /// Remove text from a model round that yielded a tool call instead.
    AssistantDraftReset {
        session_id: String,
        message_id: String,
    },
    /// Incremental provider reasoning for one model round: the
    /// frontend appends it to that round's thought body live. The
    /// persisted segment (with its measured label) replaces the live
    /// fragments when the thread refetch lands.
    ReasoningDelta {
        session_id: String,
        message_id: String,
        text: String,
    },
    /// A tool call started/finished (mirrors the tool row payload).
    ToolUpdate {
        session_id: String,
        message: MessageDto,
    },
    ContextCompacted {
        session_id: String,
        older_turns: usize,
        tool_rounds: usize,
        carried_notes: bool,
    },
    /// The turn finished (worked duration label included when known).
    TurnDone {
        session_id: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        worked_label: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        outcome: Option<String>,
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
    fn message_kinds_serialize_kebab() {
        let msg = MessageDto::FilesChanged {
            id: "m1".into(),
            files: vec![ChangedFileDto {
                path: "a.py".into(),
                stat: Some("+1".into()),
            }],
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"kind\":\"files-changed\""), "{json}");
        assert!(json.contains("\"path\":\"a.py\""), "{json}");
    }

    #[test]
    fn assistant_optional_fields_skip_when_none() {
        let msg = MessageDto::Assistant {
            id: "a1".into(),
            text: "hi".into(),
            thought_label: None,
            thought_body: None,
            worked_label: None,
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert!(!json.contains("thoughtLabel"), "{json}");
        assert_eq!(msg.id(), "a1");
    }

    #[test]
    fn tool_call_fields_are_additive_optional() {
        let msg = MessageDto::Tool {
            id: "t1".into(),
            verb: "Ran".into(),
            target: "cargo test".into(),
            stat: None,
            detail: None,
            diff: None,
            files: None,
            call_id: Some("srv-1".into()),
            name: Some("run_command".into()),
            args_json: Some("{}".into()),
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"callId\":\"srv-1\""), "{json}");
        assert_eq!(serde_json::from_str::<MessageDto>(&json).unwrap(), msg);
        let legacy: MessageDto =
            serde_json::from_str(r#"{"kind":"tool","id":"t0","verb":"Read","target":"a.rs"}"#)
                .unwrap();
        match legacy {
            MessageDto::Tool {
                call_id,
                name,
                args_json,
                ..
            } => {
                assert_eq!((call_id, name, args_json), (None, None, None));
            }
            other => panic!("expected tool, got {other:?}"),
        }
    }

    #[test]
    fn event_tags_are_kebab() {
        let ev = AgentEvent::TurnDone {
            session_id: "s1".into(),
            worked_label: Some("1m 9s".into()),
            outcome: None,
        };
        let json = serde_json::to_string(&ev).unwrap();
        assert!(json.contains("\"type\":\"turn-done\""), "{json}");
        assert!(json.contains("\"workedLabel\":\"1m 9s\""), "{json}");
    }
}
