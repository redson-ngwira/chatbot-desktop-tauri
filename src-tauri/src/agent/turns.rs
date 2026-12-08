//! Agent turn command: one user message through the turn loop.
//!
//! [`agent_send_message`] validates the session and workspace root,
//! picks a model client ([`client`]: direct env-configured provider
//! when `REDCHATS_AGENT_API_KEY` is set, otherwise the Redchats
//! gateway ephemeral client with the Rust session cookie), and runs
//! `redchats-agent-core`'s `run_turn` on a blocking thread against
//! the shared session service. The final assistant message id is
//! reserved on the session service before streaming starts, so a
//! drain thread can emit [`AgentEvent::AssistantDelta`]s socket-live
//! during the turn under that id (see [`DeltaTapClient`]); afterwards
//! it emits one host [`AgentEvent::Message`]/
//! [`AgentEvent::ToolUpdate`] per newly appended message on
//! [`AGENT_EVENT`] (the final assistant `Message` upserts the same
//! id the deltas used), a terminal done/error event, and persists
//! the store.
//!
//! Outcome honesty: a shell call the guardian cannot approve ends
//! the turn as `needs_approval` with nothing executed — that status
//! *is* the result (the frontend refresh shows the tool row).
//! Approval *resume* is a later wave: `redchats-protocol` already
//! carries `PendingApproval` shapes and the tool row records the
//! pending command in its detail, but persisting/resuming a pending
//! approval across commands is deliberately not faked here.

pub mod client;

use std::path::PathBuf;

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use redchats_agent_core::client::{ModelClient, ModelClientFactory, ModelReply};
use redchats_agent_core::guardian::Guardian;
use redchats_agent_core::session::turn_loop::{
    TurnError, TurnEvent, TurnOutcome, run_turn_ext,
};
use redchats_agent_core::tools::handlers::ToolHandlers;
use redchats_config::AgentConfig;
use redchats_execpolicy_rules::Policy;
use redchats_protocol::Message;
use redchats_tools::ToolSpec;

use super::protocol::{
    AGENT_EVENT, FILES_CHANGED_EVENT, AgentEvent as HostAgentEvent, ChangedFileDto, DiffLineDto,
    DiffLineKind as HostDiffLineKind, MessageDto,
};
use super::sessions;
use super::state::AgentState;

/// Model rounds per turn (tool batches the model may request).
pub const MAX_STEPS: usize = 8;

/// Result returned to the frontend bridge.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SendResult {
    /// `completed` | `needs_approval` | `max_steps` | `error`.
    pub status: String,
    /// Final assistant text, or the model error detail for `error`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
}

/// What one turn produced, for the command wrapper to emit/persist.
#[derive(Debug)]
pub(crate) struct TurnRun {
    pub result: SendResult,
    /// Protocol messages appended by this turn, in order.
    pub new_messages: Vec<Message>,
    /// Turn-loop events (kept for the later streaming wave).
    #[allow(dead_code)]
    pub events: Vec<TurnEvent>,
}

/// Tap wrapper around the chosen model client: every delta the inner
/// client reports during `complete_streaming` is forwarded both to
/// the turn loop's own callback (which records it as a
/// [`TurnEvent::AssistantDelta`]) and onto a channel a drain thread
/// emits live as [`AgentEvent::AssistantDelta`]s during the turn.
///
/// The assistant id is minted before streaming starts
/// (`SessionService::reserve_assistant_id` in `agent_send_message`)
/// and `complete_assistant` consumes that exact reservation, so the
/// live deltas and the final assistant `Message` event upsert the
/// same row with no duplicates. The tap carries its stream identity
/// (`session_id`/`message_id`) for correlation; the drain thread
/// holds its own clones of the same ids because it outlives the
/// channel the tap forwards text on (hence `dead_code` allowance —
/// the tap itself only forwards delta text).
#[allow(dead_code)]
pub(crate) struct DeltaTapClient {
    inner: Box<dyn ModelClient + Send>,
    tx: std::sync::mpsc::Sender<String>,
    session_id: String,
    message_id: String,
}

impl ModelClient for DeltaTapClient {
    fn complete(&mut self, history: &[Message], tools: &[ToolSpec]) -> Result<ModelReply, String> {
        self.inner.complete(history, tools)
    }

    fn complete_streaming(
        &mut self,
        history: &[Message],
        tools: &[ToolSpec],
        on_delta: &mut dyn FnMut(String),
    ) -> Result<ModelReply, String> {
        let tx = self.tx.clone();
        self.inner.complete_streaming(history, tools, &mut |delta| {
            let _ = tx.send(delta.clone());
            on_delta(delta);
        })
    }
}

/// Model string stamped on the [`TurnContext`](redchats_agent_core::session::TurnContext):
/// the caller's override, else (env-provider turns only)
/// `REDCHATS_AGENT_MODEL`, else the provider default. Gateway turns
/// without an explicit model stamp empty and let the backend decide.
fn resolve_ctx_model(model: Option<String>, env_provider: bool) -> String {
    if let Some(model) = model.filter(|value| !value.trim().is_empty()) {
        return model;
    }
    if env_provider {
        return std::env::var("REDCHATS_AGENT_MODEL")
            .ok()
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| "gpt-4o-mini".to_owned());
    }
    String::new()
}

/// Run one turn against `state`. Blocking (model HTTP + tools), so
/// callers run it via `spawn_blocking`. The session lock is held for
/// the turn — `run_turn` needs `&mut SessionService` throughout —
/// which serializes session commands behind an in-flight turn.
/// Empty/blank cwd (the sync TS data source carries no cwd) resolves
/// to the process working directory; anything else is used verbatim.
fn resolve_cwd(cwd: &str) -> PathBuf {
    if cwd.trim().is_empty() {
        std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
    } else {
        PathBuf::from(cwd)
    }
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn run_turn_inner(
    state: &AgentState,
    session_id: &str,
    text: &str,
    model: &str,
    cwd: &str,
    client: &mut (dyn ModelClient + Send),
    spill_dir: Option<std::path::PathBuf>,
    factory: Option<&ModelClientFactory>,
) -> Result<TurnRun, String> {
    let cwd_path = resolve_cwd(cwd);
    let config = AgentConfig {
        model: Some(model.to_owned()).filter(|value| !value.trim().is_empty()),
        ..AgentConfig::default()
    };
    // config.sandbox (default true) drives bubblewrap execution;
    // a missing backend fails closed in the shell tool, never direct.
    let mut handlers = ToolHandlers::try_sandboxed_from_config(cwd_path.clone(), &config, &[])
        .map_err(|error| error.to_string())?;
    if let Some(dir) = spill_dir {
        handlers = handlers.with_spiller(crate::agent::spill::spill_writer(dir));
    }
    let guardian = Guardian::from_config(&config);
    let policy: Policy = guardian.policy.clone();

    let (result, new_messages, events) = {
        let mut sessions = state.lock_sessions()?;
        if sessions.engine().get(session_id).is_none() {
            // Turn ends without an assistant message: drop any
            // reserved id so it cannot leak into a later turn.
            sessions.clear_reserved_assistant();
            return Err("session not found".to_owned());
        }
        let before = sessions.messages(session_id).len();
        let ctx = sessions.begin_turn(session_id, model, config.approval_mode, cwd_path);
        let mut events = Vec::new();
        let outcome = run_turn_ext(
            &mut sessions,
            &ctx,
            text,
            client,
            &handlers,
            &guardian,
            &policy,
            MAX_STEPS,
            &mut events,
            factory,
            0,
        );
        let result = match outcome {
            Ok(TurnOutcome::Completed { text }) => SendResult {
                status: "completed".to_owned(),
                text: Some(text),
            },
            Ok(TurnOutcome::NeedsApproval { .. }) => SendResult {
                status: "needs_approval".to_owned(),
                text: None,
            },
            Ok(TurnOutcome::MaxStepsExceeded) => SendResult {
                status: "max_steps".to_owned(),
                text: None,
            },
            Err(TurnError::UnknownThread(_)) => {
                sessions.clear_reserved_assistant();
                return Err("session not found".to_owned());
            }
            Err(TurnError::Model(message)) => {
                // Persist the failure as a visible assistant row so it
                // survives the frontend's post-send refetch (which
                // would otherwise wipe a purely client-side error row).
                sessions.complete_assistant(
                    session_id,
                    &format!("Something went wrong: {message}"),
                    None,
                    "now",
                );
                SendResult {
                    status: "error".to_owned(),
                    text: Some(message),
                }
            }
        };
        // Completed/error outcomes consumed the reservation via
        // `complete_assistant`; needs-approval/max-steps never call
        // it, so clear unconditionally to drop a still-pending
        // reservation (a no-op when already consumed).
        sessions.clear_reserved_assistant();
        let after = sessions.messages(session_id);
        let new_messages = if after.len() > before {
            after[before..].to_vec()
        } else {
            Vec::new()
        };
        (result, new_messages, events)
    };
    state.persist()?;
    Ok(TurnRun {
        result,
        new_messages,
        events,
    })
}

/// Convert a protocol message to the host DTO vocabulary (the two
/// mirror each other field-for-field; see `protocol.rs`).
fn message_to_dto(message: &Message) -> MessageDto {
    match message.clone() {
        Message::User { id, text } => MessageDto::User { id, text },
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
        },
        Message::Plan { id, title, summary } => MessageDto::Plan { id, title, summary },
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

fn event_for_message(session_id: &str, message: &Message) -> HostAgentEvent {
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

/// Send one user message and run the turn to completion.
///
/// Validates that the session exists and `cwd` is an existing
/// directory before any model call, chooses the model client (env
/// provider when `REDCHATS_AGENT_API_KEY` is set, else the gateway
/// ephemeral client with the session cookie fetched here, on the
/// async side, where the cookie jar can be awaited), then runs the
/// turn on a blocking thread.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn agent_send_message(
    app: AppHandle,
    agent_state: State<'_, AgentState>,
    api_state: State<'_, crate::api::AppState>,
    session_id: String,
    text: String,
    model: Option<String>,
    cwd: String,
) -> Result<SendResult, String> {
    // Fail fast on a missing workspace root (run_turn_inner checks
    // again inside the blocking closure).
    ToolHandlers::new(resolve_cwd(&cwd)).map_err(|error| error.to_string())?;
    // Mint the final assistant message id BEFORE streaming starts:
    // `complete_assistant` will consume this exact reservation, so
    // deltas emitted live during the turn and the final `Message`
    // event upsert the same row. Reserve only after the session
    // existence check, inside the same brief lock.
    let reserved_id = {
        let mut sessions = agent_state.lock_sessions()?;
        if sessions.engine().get(&session_id).is_none() {
            return Err("session not found".to_owned());
        }
        sessions.reserve_assistant_id()
    };

    let env_key = std::env::var("REDCHATS_AGENT_API_KEY").ok();
    let env_provider =
        client::client_kind_for_key(env_key.as_deref()) == client::ClientKind::EnvProvider;
    let ctx_model = resolve_ctx_model(model.clone(), env_provider);
    // The gateway cookie is fetched here (async) and handed to the
    // blocking client as an owned header string. It is never logged.
    let (backend, cookie_header) = if env_provider {
        (String::new(), None)
    } else {
        let cookie =
            sessions::session_cookie_header(api_state.inner(), Some(&app), "/api/chat/ephemeral")
                .await;
        (api_state.inner().backend.clone(), cookie)
    };
    // Build the blocking HTTP client INSIDE spawn_blocking: building a
    // reqwest blocking client on a Tokio runtime worker deadlocks.
    let (delta_tx, delta_rx) = std::sync::mpsc::channel::<String>();
    // Live path: a drain thread owns the receiver, an `AppHandle`
    // clone and the session/reserved ids, emitting each tapped delta
    // as an `AssistantDelta` event the moment it arrives during the
    // turn (not after it). The tap is dropped when the blocking
    // closure ends, closing the channel so the loop exits; the
    // thread is joined after `spawn_blocking` completes — before
    // the final `Message` events below — so ordering stays: live
    // deltas first, then the final upsert under the same id.
    let drain_app = app.clone();
    let drain_session_id = session_id.clone();
    let tap_message_id = reserved_id.clone();
    let drain_handle = std::thread::spawn(move || {
        while let Ok(text) = delta_rx.recv() {
            let _ = drain_app.emit(
                AGENT_EVENT,
                HostAgentEvent::AssistantDelta {
                    session_id: drain_session_id.clone(),
                    message_id: reserved_id.clone(),
                    text,
                },
            );
        }
    });
    let spill_dir = crate::agent::files::journal_dir(&app)
        .ok()
        .map(|d| crate::agent::spill::spill_dir_for(&d));
    let state_clone = agent_state.inner().clone();
    let session_for_turn = session_id.clone();
    let session_for_event = session_id.clone();
    // Sub-agent factory: each `task` child builds a fresh client
    // from the same provider config (never shared mutable state).
    let factory = {
        let model = model.clone();
        let backend = backend.clone();
        let cookie_header = cookie_header.clone();
        move || client::build_client(model.clone(), backend.clone(), cookie_header.clone())
    };
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let client_box = client::build_client(model, backend, cookie_header)?;
        let mut tap_client = DeltaTapClient {
            inner: client_box,
            tx: delta_tx,
            session_id: session_for_turn.clone(),
            message_id: tap_message_id,
        };
        run_turn_inner(
            &state_clone,
            &session_for_turn,
            &text,
            &ctx_model,
            &cwd,
            &mut tap_client,
            spill_dir,
            Some(&factory),
        )
    })
    .await
    .map_err(|error| format!("turn task failed to join: {error}"));
    // The tap dropped with the blocking closure, closing the channel;
    // joining the drain thread guarantees every live delta was
    // emitted before the final Message upserts below.
    let _ = drain_handle.join();
    // Two `?`s: unwrap the join result, then the turn result.
    let run = joined??;

    for message in &run.new_messages {
        let _ = app.emit(AGENT_EVENT, event_for_message(&session_for_event, message));
    }
    // Workspace mutations from this turn notify file panes (M2:
    // `code:files-changed` with `{paths}`; external edits are not
    // watched in this slice).
    let changed_paths: Vec<String> = run
        .new_messages
        .iter()
        .filter_map(|message| match message {
            Message::Tool {
                verb,
                target,
                stat: Some(stat),
                ..
            } if stat == "done" && matches!(verb.as_str(), "Wrote" | "Edited") => {
                Some(target.clone())
            }
            _ => None,
        })
        .collect();
    if !changed_paths.is_empty() {
        let _ = app.emit(
            FILES_CHANGED_EVENT,
            serde_json::json!({ "paths": changed_paths }),
        );
    }
    if run.result.status == "error" {
        let _ = app.emit(
            AGENT_EVENT,
            HostAgentEvent::TurnError {
                session_id: session_for_event.clone(),
                message: run.result.text.clone().unwrap_or_default(),
            },
        );
    } else {
        let _ = app.emit(
            AGENT_EVENT,
            HostAgentEvent::TurnDone {
                session_id: session_for_event.clone(),
                worked_label: None,
            },
        );
    }
    Ok(run.result)
}

#[cfg(test)]
mod tests;
