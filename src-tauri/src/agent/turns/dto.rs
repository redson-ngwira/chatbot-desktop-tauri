//! Host DTO mapping for turn outcomes (moved from `turns.rs`).

use redchats_code_core::policy::ToolKind;
use redchats_protocol::Message;

use super::super::protocol::{
    AgentEvent as HostAgentEvent, ChangedFileDto, DiffLineDto, DiffLineKind as HostDiffLineKind,
    MessageDto,
};
use super::super::tools;

pub(crate) fn kind_wire(tool: &str) -> &'static str {
    match tools::kind_for(tool) {
        ToolKind::Read => "read",
        ToolKind::Edit => "edit",
        ToolKind::Check => "check",
    }
}

/// Convert a protocol message to the host DTO vocabulary (the two
/// mirror each other field-for-field; see `protocol.rs`).
pub(crate) fn message_to_dto(message: &Message) -> MessageDto {
    match message.clone() {
        Message::User { id, text, mode } => MessageDto::User { id, text, mode },
        Message::Assistant {
            id,
            text,
            thought_label,
            thought_body,
            worked_label,
        } => MessageDto::Assistant {
            id,
            text,
            thought_label,
            thought_body,
            worked_label,
        },
        Message::Tool {
            id,
            verb,
            target,
            stat,
            detail,
            diff,
            files,
            call_id,
            name,
            args_json,
        } => MessageDto::Tool {
            id,
            verb,
            target,
            stat,
            detail,
            diff: diff.map(|lines| {
                lines
                    .into_iter()
                    .map(|line| DiffLineDto {
                        kind: match line.kind {
                            redchats_protocol::DiffLineKind::Add => HostDiffLineKind::Add,
                            redchats_protocol::DiffLineKind::Del => HostDiffLineKind::Del,
                            redchats_protocol::DiffLineKind::Ctx => HostDiffLineKind::Ctx,
                        },
                        text: line.text,
                        old_no: line.old_no,
                        new_no: line.new_no,
                    })
                    .collect()
            }),
            files,
            call_id,
            name,
            args_json,
        },
        Message::Plan { id, title, summary } => MessageDto::Plan { id, title, summary },
        Message::ModeSwitch { id, state, reason, target } => {
            MessageDto::ModeSwitch { id, state, reason, target }
        }
        Message::Build { id, plan_id, title, todos } => MessageDto::Build {
            id,
            plan_id,
            title,
            todos: todos
                .into_iter()
                .map(|todo| super::super::protocol::BuildTodoDto { text: todo.text, status: todo.status })
                .collect(),
        },
        Message::FilesChanged { id, files } => MessageDto::FilesChanged {
            id,
            files: files
                .into_iter()
                .map(|file| ChangedFileDto {
                    path: file.path,
                    stat: file.stat,
                })
                .collect(),
        },
        Message::CanvasArtifact { id, title, file } => {
            MessageDto::CanvasArtifact { id, title, file }
        }
        Message::BrowserArtifact { id, title, url } => {
            MessageDto::BrowserArtifact { id, title, url }
        }
    }
}

pub(crate) fn event_for_message(session_id: &str, message: &Message) -> HostAgentEvent {
    let dto = message_to_dto(message);
    if matches!(message, Message::Tool { .. }) {
        HostAgentEvent::ToolUpdate {
            session_id: session_id.to_owned(),
            message: dto,
        }
    } else {
        HostAgentEvent::Message {
            session_id: session_id.to_owned(),
            message: dto,
        }
    }
}
