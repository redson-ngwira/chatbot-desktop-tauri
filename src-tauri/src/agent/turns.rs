//! Agent turn command: one user message through the turn loop.
//!
//! [`agent_send_message`] validates the session and workspace root,
//! picks a model client ([`client`]: env provider when
//! `REDCHATS_AGENT_API_KEY` is set, else the gateway client with the
//! Rust session cookie), and runs `run_turn_ext_hooked` on a blocking
//! thread against the shared session service. The final assistant id
//! is reserved before streaming, so a drain thread emits
//! [`AgentEvent::AssistantDelta`]s socket-live under that id (see
//! [`DeltaTapClient`]); afterwards one host `Message`/`ToolUpdate`
//! per newly appended message goes to [`AGENT_EVENT`], plus a
//! terminal done/error event, and the store persists. Cancellation
//! is cooperative via the state flag registry (`agent_cancel_turn`);
//! the pre-edit hook snapshots an existing file to the checkpoint
//! store before the turn writes it.
//!
//! Outcome honesty: a shell call the guardian cannot approve ends
//! the turn as `needs_approval` with nothing executed — that status
//! *is* the result. The pending call (session, tool, exact
//! `args_json`, extracted command) is persisted in [`AgentState`]
//! pending approvals (in-memory only, one per session, host-minted
//! call id) and surfaced as [`SendResult::pending_approval`];
//! `agent_execute_approved_shell` refuses without an exact pending
//! match and clears the record only after the command executes.
//! Full resume-by-id is not claimed: `TurnOutcome::NeedsApproval`
//! does not expose the tool-row id, the approved-shell command
//! takes the raw command string, and a restart drops pending
//! approvals (runs/tickets likewise).
//!
//! Follow-up queue: texts queued via `agent_queue_message` (see
//! `super::queue`) chain inside this command after a chainable turn
//! settles (`completed`/`max_steps`/`cancelled`), each as its own
//! turn with a fresh cooperative cancel flag and the same events;
//! the returned [`SendResult`] is the last chained turn's. At the
//! chain cap ([`super::queue::MAX_CHAINED_TURNS`]) or on
//! `error`/`needs_approval` the command stops and leaves the
//! remainder queued for an explicit frontend flush.

pub mod client;
pub(crate) mod cwd;
mod deltas;
mod dto;
mod emit;
mod resolve;

use resolve::resolve_ctx_model;

use cwd::resolve_send_cwd;

use deltas::DeltaTapClient;
use dto::kind_wire;

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use redchats_agent_core::client::{ModelClient, ModelClientFactory};
use redchats_agent_core::guardian::Guardian;
use redchats_agent_core::session::turn_loop::{
    BeforeEditHook, TurnCancel, TurnError, TurnEvent, TurnOutcome, run_turn_ext_hooked,
};
use redchats_agent_core::tools::handlers::ToolHandlers;
use redchats_config::AgentConfig;
use redchats_execpolicy_rules::Policy;
use redchats_protocol::{Message, PendingApproval};

use super::protocol::{AGENT_EVENT, AgentEvent as HostAgentEvent};
use super::sessions;
use super::state::{AgentState, PendingApprovalRecord};

/// Model rounds per turn (tool batches the model may request).
pub const MAX_STEPS: usize = 8;

/// Result returned to the frontend bridge.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SendResult {
    /// `completed` | `needs_approval` | `max_steps` | `cancelled` | `error`.
    pub status: String,
    /// Final assistant text, or the model error detail for `error`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    /// The pending approval this turn ended on, when
    /// `status == "needs_approval"` (also persisted in
    /// `AgentState` pending approvals for the session).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pending_approval: Option<PendingApproval>,
}

static NEXT_PENDING_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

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
    // Session-root rule (see `resolve_send_cwd`); a fresh bind is
    // persisted by the `state.persist()` at the end of this fn.
    let (cwd_path, _) = resolve_send_cwd(state, session_id, cwd)?;
    let config = AgentConfig {
        model: Some(model.to_owned()).filter(|value| !value.trim().is_empty()),
        ..AgentConfig::default()
    };
    // config.sandbox (default true) drives bubblewrap execution;
    // a missing backend fails closed in the shell tool, never direct.
    let mut handlers = ToolHandlers::try_sandboxed_from_config(cwd_path.clone(), &config, &[])
        .map_err(|error| error.to_string())?;
    // Checkpoint dir is the spill dir's sibling (app-data derived).
    let checkpoint_dir = spill_dir
        .as_ref()
        .and_then(|dir| dir.parent().map(|app_data| app_data.join("checkpoints")));
    if let Some(dir) = spill_dir {
        handlers = handlers.with_spiller(crate::agent::spill::spill_writer(dir));
    }
    let guardian = Guardian::from_config(&config);
    let policy: Policy = guardian.policy.clone();
    // Cooperative cancel flag in the state registry (cleared on settle).

    let cancel_flag = state.begin_cancellation(session_id)?;
    let cancel = TurnCancel::from_flag(cancel_flag);
    // Pre-edit hook: snapshot an existing file before writing it;
    // a failed snapshot refuses the edit (no write without rollback).
    let before_edit: Option<BeforeEditHook> = checkpoint_dir.map(|checkpoint_dir| {
            let root = cwd_path.clone();
            let hook: BeforeEditHook = std::sync::Arc::new(move |path: &str| {
                if !root.join(path).is_file() {
                    return Ok(());
                }
                crate::agent::checkpoints::snapshot(&root, &checkpoint_dir, path).map(|_| ())
            });
            hook
        });

    let (result, new_messages, events) = {
        let mut sessions = state.lock_sessions()?;
        if sessions.engine().get(session_id).is_none() {
            // Turn ends without an assistant message: drop any
            // reserved id so it cannot leak into a later turn.
            sessions.clear_reserved_assistant();
            drop(sessions);
            state.end_cancellation(session_id);
            return Err("session not found".to_owned());
        }
        let before = sessions.messages(session_id).len();
        let ctx = sessions.begin_turn(session_id, model, config.approval_mode, cwd_path);
        let mut events = Vec::new();
        let outcome = run_turn_ext_hooked(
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
            &cancel,
            before_edit.as_ref(),
        );
        let result = match outcome {
            Ok(TurnOutcome::Completed { text }) => {
                // The turn moved past any earlier pending approval.
                if let Ok(mut pending) = state.lock_pending_approvals() {
                    pending.remove(session_id);
                }
                SendResult {
                    status: "completed".to_owned(),
                    text: Some(text),
                    pending_approval: None,
                }
            }
            Ok(TurnOutcome::NeedsApproval { call }) => {
                let seq = NEXT_PENDING_SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
                let call_id = format!("pending-approval-{seq}");
                let command = serde_json::from_str::<serde_json::Value>(&call.args_json)
                    .ok()
                    .and_then(|value| crate::agent::tickets::check_command(&value));
                let detail = command.clone().unwrap_or_else(|| call.args_json.clone());
                let record = PendingApprovalRecord {
                    session_id: session_id.to_owned(),
                    call_id: call_id.clone(),
                    tool: call.name.clone(),
                    kind: kind_wire(&call.name).to_owned(),
                    args_json: call.args_json.clone(),
                    command,
                };
                if let Ok(mut pending) = state.lock_pending_approvals() {
                    pending.insert(session_id.to_owned(), record);
                }
                SendResult {
                    status: "needs_approval".to_owned(),
                    text: None,
                    pending_approval: Some(PendingApproval {
                        call_id,
                        prompt: format!("Run {}?", call.name),
                        detail,
                        tool: call.name.clone(),
                        kind: kind_wire(&call.name).to_owned(),
                    }),
                }
            }
            Ok(TurnOutcome::MaxStepsExceeded) => SendResult {
                status: "max_steps".to_owned(),
                text: None,
                pending_approval: None,
            },
            Ok(TurnOutcome::Cancelled) => SendResult {
                // No completion appended for the cancellation itself.
                status: "cancelled".to_owned(),
                text: None,
                pending_approval: None,
            },
            Err(TurnError::UnknownThread(_)) => {
                sessions.clear_reserved_assistant();
                drop(sessions);
                state.end_cancellation(session_id);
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
                    pending_approval: None,
                }
            }
        };
        // Drop any still-pending reservation (no-op if consumed).
        sessions.clear_reserved_assistant();
        let after = sessions.messages(session_id);
        let new_messages = if after.len() > before {
            after[before..].to_vec()
        } else {
            Vec::new()
        };
        (result, new_messages, events)
    };
    state.end_cancellation(session_id);
    state.persist()?;
    Ok(TurnRun {
        result,
        new_messages,
        events,
    })
}

/// Send one user message and run the turn to completion. Validates
/// the session/`cwd` before any model call, chooses the client
/// (env provider, else gateway with the cookie fetched here on the
/// async side), then runs the turn on a blocking thread. After a
/// chainable turn settles, queued follow-ups chain as subsequent
/// turns in this same invocation (see `super::queue`); the returned
/// result is the last turn actually run.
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
    // Fail fast on a missing root; a fresh session bind persists
    // now so it survives even if the turn later fails to start.
    let (_, newly_bound) = resolve_send_cwd(agent_state.inner(), &session_id, &cwd)?;
    if newly_bound {
        agent_state.persist()?;
    }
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
            sessions::session_cookie_header(api_state.inner(), Some(&app), "/api/conversations")
                .await;
        (api_state.inner().backend.clone(), cookie)
    };
    let spill_dir = crate::agent::files::journal_dir(&app)
        .ok()
        .map(|d| crate::agent::spill::spill_dir_for(&d));

    let mut next_text = text;
    let mut chained: usize = 0;
    loop {
        // Reserve the final assistant id before streaming; deltas and
        // the final `Message` upsert the same row under this id.
        let reserved_id = {
            let mut sessions = agent_state.lock_sessions()?;
            if sessions.engine().get(&session_id).is_none() {
                return Err("session not found".to_owned());
            }
            sessions.reserve_assistant_id()
        };
        // Build the blocking HTTP client INSIDE spawn_blocking:
        // building a reqwest blocking client on a Tokio runtime
        // worker deadlocks.
        let (delta_tx, delta_rx) = std::sync::mpsc::channel::<String>();
        // Drain thread emits each tapped delta live; joined after the
        // blocking closure (before final `Message`s) so ordering holds.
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
        let turn_text = std::mem::take(&mut next_text);
        let ctx_model_turn = ctx_model.clone();
        let state_clone = agent_state.inner().clone();
        let session_for_turn = session_id.clone();
        let model_turn = model.clone();
        let backend_turn = backend.clone();
        let cookie_turn = cookie_header.clone();
        let cwd_turn = cwd.clone();
        let spill_turn = spill_dir.clone();
        // Sub-agent factory: each `task` child builds a fresh client
        // from the same provider config (never shared mutable state).
        let factory = {
            let model = model.clone();
            let backend = backend.clone();
            let cookie_header = cookie_header.clone();
            let cwd = cwd.clone();
            move || {
                client::build_client(
                    model.clone(),
                    backend.clone(),
                    cookie_header.clone(),
                    Some(cwd.clone()),
                )
            }
        };
        let joined = tauri::async_runtime::spawn_blocking(move || {
            let client_box = client::build_client(
                model_turn,
                backend_turn,
                cookie_turn,
                Some(cwd_turn.clone()),
            )?;
            let mut tap_client = DeltaTapClient {
                inner: client_box,
                tx: delta_tx,
                session_id: session_for_turn.clone(),
                message_id: tap_message_id,
            };
            run_turn_inner(
                &state_clone,
                &session_for_turn,
                &turn_text,
                &ctx_model_turn,
                &cwd_turn,
                &mut tap_client,
                spill_turn,
                Some(&factory),
            )
        })
        .await
        .map_err(|error| format!("turn task failed to join: {error}"));
        // Join guarantees every live delta preceded the final upserts.
        let _ = drain_handle.join();
        // Two `?`s: unwrap the join result, then the turn result.
        let run = joined??;
        emit::emit_run_events(&app, &session_id, &run);
        // Chain the next queued follow-up, if any, as a subsequent
        // turn in this invocation (fresh cancel flag inside
        // `run_turn_inner`); otherwise return this turn's result.
        match super::queue::advance_after_turn(
            agent_state.inner(),
            &session_id,
            &run.result.status,
            chained,
        )? {
            Some(queued) => {
                chained += 1;
                next_text = queued;
            }
            None => return Ok(run.result),
        }
    }
}

/// Request cooperative cancellation of a session's live turn.
/// Returns `true` when a turn was in flight (its flag is now set;
/// the loop stops at the next deterministic seam — an in-flight
/// model call or syscall is not preempted). A repeated or late
/// cancel is a harmless `false`.
#[tauri::command]
pub fn agent_cancel_turn(
    agent_state: State<'_, AgentState>,
    session_id: String,
) -> Result<bool, String> {
    agent_state.cancel_turn(&session_id)
}

#[cfg(test)]
mod tests;
