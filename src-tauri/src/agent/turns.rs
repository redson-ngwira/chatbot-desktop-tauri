//! Agent turn command: one user message through the turn loop.
//!
//! [`agent_send_message`] validates the session and workspace root,
//! picks the model client ([`client`]: always the gateway client
//! with the Rust session cookie — the signed-in backend is the
//! only model provider for agent mode since 2026-12-09), and runs
//! `run_turn_ext_hooked` on a blocking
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
//! A shell request that needs approval suspends the turn. The host
//! records the exact command and its transcript row. Agent approval
//! decisions replace that row with the result and resume inference.
//! Pending approval records live in memory and expire on restart.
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
mod approval_resume;
mod canvas_result;
pub(crate) mod cwd;
mod deltas;
mod dto;
mod emit;
mod plan_result;
use plan_result::PlanBuildRequest;
pub(crate) mod project_context;
use project_context::FileReference;
mod resolve;

use resolve::resolve_ctx_model;

use cwd::resolve_send_cwd;

use deltas::DeltaTapClient;
use dto::kind_wire;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use redchats_agent_core::client::{ModelClient, ModelClientFactory};
use redchats_agent_core::guardian::Guardian;
use redchats_agent_core::session::turn_loop::{
    BeforeEditHook, TurnCancel, TurnError, ToolObserver, TurnEvent, TurnOutcome, run_turn_observed,
};
use redchats_agent_core::session::TurnMode;
use redchats_agent_core::tools::handlers::ToolHandlers;
use redchats_execpolicy_rules::Policy;
use redchats_protocol::{Message, PendingApproval};

use super::protocol::{AGENT_EVENT, AgentEvent as HostAgentEvent};
use super::sessions;
use super::state::{AgentState, PendingApprovalRecord, PendingContinuation};
use approval_resume::{TurnRequest, pending_record, resolve_approval};
use redchats_config::AgentConfig;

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

#[cfg(test)]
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
    run_turn_inner_with_mode(
        state, session_id, Some(text), model, cwd, client, spill_dir, factory, TurnMode::Code, None, None, None, &[], None, None,
    )
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn run_turn_inner_with_mode(
    state: &AgentState,
    session_id: &str,
    text: Option<&str>,
    model: &str,
    cwd: &str,
    client: &mut (dyn ModelClient + Send),
    spill_dir: Option<std::path::PathBuf>,
    factory: Option<&ModelClientFactory>,
    mode: TurnMode,
    observer: Option<&ToolObserver<'_>>,
    approval: Option<(PendingApprovalRecord, bool)>,
    request_cancel: Option<&TurnCancel>,
    context_files: &[FileReference],
    skill_home: Option<&std::path::Path>,
    plan_build: Option<&PlanBuildRequest>,
) -> Result<TurnRun, String> {
    // Session-root rule (see `resolve_send_cwd`); a fresh bind is
    // persisted by the `state.persist()` at the end of this fn.
    let (cwd_path, _) = resolve_send_cwd(state, session_id, cwd)?;
    let approval_mode = super::settings_store::setting_string(state, "agents.runMode")
        .and_then(|value| redchats_config::ApprovalMode::parse(&value))
        .unwrap_or_default();
    let sandbox = super::settings_store::setting_string(state, "agents.sandbox")
        .map(|value| value != "false")
        .unwrap_or(true);
    let config = AgentConfig {
        model: Some(model.to_owned()).filter(|value| !value.trim().is_empty()),
        approval_mode,
        sandbox,
        ..AgentConfig::default()
    };
    // config.sandbox (default true) drives bubblewrap execution;
    // a missing backend fails closed in the shell tool, never direct.
    let mut handlers = ToolHandlers::try_sandboxed_from_config(cwd_path.clone(), &config, &[])
        .map_err(|error| error.to_string())?;
    if let Some(home) = spill_dir.as_ref().and_then(|path| path.parent()).map(|path| path.join("agent-worktrees")) {
        handlers = handlers.with_worker_allocator(super::worktree_workers::allocator(home));
    }
    // Checkpoint dir is the spill dir's sibling (app-data derived).
    let checkpoint_dir = spill_dir
        .as_ref()
        .and_then(|dir| dir.parent().map(|app_data| app_data.join("checkpoints")));
    let undo_dir = checkpoint_dir.as_ref().map(|dir| dir.join("direct-edits"));
    if let Some(dir) = spill_dir {
        if let Some(parent) = dir.parent() {
            handlers = handlers.with_background_registry(
                state.background_tasks.clone(),
                parent.join("background"),
            );
        }
        handlers = handlers.with_spiller(crate::agent::spill::spill_writer(dir));
    }
    let profiles = super::agent_profiles::discover(Some(&cwd_path), skill_home);
    handlers = handlers.with_agent_profiles(profiles.into_iter().map(|profile| (profile.name, profile.instructions)).collect());
    let permissions = state.session_permissions.lock().map_err(|error| error.to_string())?
        .get(session_id).cloned().unwrap_or_default();
    // Run Mode (Settings > Agents): Auto-review lets sandboxed
    // commands run without asking (Cursor's default); Run everything
    // never asks; Allowlist asks unless allowlisted/session-granted.
    // Built-in deny prefixes stay forbidden in every mode.
    let auto_run_sandboxed = (permissions.run_in_sandbox && config.sandbox)
        || (config.approval_mode == redchats_config::ApprovalMode::AutoReview && config.sandbox)
        || config.approval_mode == redchats_config::ApprovalMode::RunEverything;
    let guardian = Guardian::from_config(&config).with_session_permissions(
        permissions.commands, auto_run_sandboxed,
    );
    let policy: Policy = guardian.policy.clone();
    // Cooperative cancel flag in the state registry (cleared on settle).

    let cancel = match request_cancel {
        Some(cancel) => cancel.clone(),
        None => TurnCancel::from_flag(state.begin_cancellation(session_id)?),
    };
    // Serialize top-level writers. Read-only side conversations can run while
    // a write-capable conversation waits for the model or its tools.
    let _writer = if mode.permits_mutations() {
        loop {
            if cancel.is_cancelled() {
                if request_cancel.is_none() { state.end_cancellation(session_id); }
                return Ok(TurnRun {
                    result: SendResult { status: "cancelled".into(), text: None, pending_approval: None },
                    new_messages: Vec::new(),
                    events: Vec::new(),
                });
            }
            match state.workspace_writer.try_lock() {
                Ok(guard) => break Some(guard),
                Err(std::sync::TryLockError::WouldBlock) => std::thread::sleep(std::time::Duration::from_millis(50)),
                Err(error) => return Err(error.to_string()),
            }
        }
    } else { None };
    if let Some((record, approved)) = approval {
        if request_cancel.is_some_and(TurnCancel::is_cancelled) {
            return Err("The approval was stopped before the command started.".to_owned());
        }
        let result = resolve_approval(state, record, approved, &handlers, &guardian)?;
        state.persist()?;
        if let Some(observe) = observer {
            observe(&result);
        }
    }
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

    let mut sessions = {
        let mut shared = state.lock_sessions()?;
        let Some(detached) = shared.detach_turn(session_id) else {
            shared.clear_reserved_assistant_for(session_id);
            if request_cancel.is_none() { state.end_cancellation(session_id); }
            return Err("session not found".to_owned());
        };
        detached
    };
    sessions.set_session_status(session_id, "running");
    let (result, new_messages, events) = {
        let before = sessions.messages(session_id).len();
        let undo_dir = undo_dir.as_deref().filter(|_| sessions.session_root(session_id).is_some());
        let mut ctx = sessions.begin_turn_with_mode(
            session_id,
            model,
            config.approval_mode,
            cwd_path,
            mode,
        );
        ctx.subagent_model = super::settings_store::setting_string(state, "models.exploreModel");
        if let Some(build) = plan_build {
            ctx.plan_build = Some(redchats_agent_core::session::PlanBuildInfo {
                plan_id: build.document_id.clone().unwrap_or_default(),
                build_id: format!("build-{}", ctx.turn_id),
                title: if build.title.trim().is_empty() { "Plan".to_owned() } else { build.title.clone() },
                todos: build.todos.iter().map(|todo| redchats_agent_core::session::PlanBuildTodo {
                    text: todo.text.clone(),
                    status: if todo.status.trim().is_empty() { "pending".to_owned() } else { todo.status.clone() },
                }).collect(),
            });
        }
        let record_edit = |id: &str, path: &std::path::Path, before: Option<&str>, after: &str| {
            if let Some(dir) = undo_dir {
                let _ = super::edit_undo::record(dir, &ctx.cwd, session_id, id, path, before, after);
            }
        };
        let last_checkpoint = std::cell::Cell::new(None::<std::time::Instant>);
        let record_activity = |message: &redchats_protocol::Message| {
            if !matches!(message, redchats_protocol::Message::Tool { stat: Some(status), .. } if status == "running")
                && let Ok(mut shared) = state.lock_sessions()
            {
                let record = redchats_agent_core::session::convert::protocol_message_to_record(message.clone());
                shared.engine_mut().append_message_if_new(session_id, record, "now");
                if last_checkpoint.get().is_none_or(|time| time.elapsed().as_secs() >= 2)
                    && state.persist_threads(&shared.to_thread_store_file()).is_ok()
                {
                    last_checkpoint.set(Some(std::time::Instant::now()));
                }
            }
            if let Some(observe) = observer { observe(message); }
        };
        let mut events = Vec::new();
        let outcome = run_turn_observed(
            &mut sessions,
            &ctx,
            text,
            client,
            &handlers,
            &guardian,
            &policy,
            // Hard round cap: a model that keeps emitting tool calls
            // must end (MaxStepsExceeded surfaces as a paused turn
            // the user can continue) instead of looping unbounded.
            Some(100),
            &mut events,
            factory,
            0,
            &cancel,
            before_edit.as_ref(),
            Some(&record_activity),
            Some(&record_edit),
            Some(&|| state.take_steering(session_id)),
        );
        let result = match outcome {
            Ok(TurnOutcome::Completed { text }) => {
                // The turn moved past any earlier pending approval.
                if let Ok(mut pending) = state.lock_pending_approvals() {
                    pending.remove(session_id);
                }
                state.persist_pending_approvals();
                if (mode == TurnMode::Plan || plan_result::turn_switched_to_plan(&sessions, session_id))
                    && let Err(error) = plan_result::record_plan(state, &mut sessions, session_id, &text, &ctx.cwd)
                {
                    sessions.complete_assistant(session_id, &format!("Could not save the plan document: {error}"), None, "now");
                }
                SendResult {
                    status: "completed".to_owned(),
                    text: Some(text),
                    pending_approval: None,
                }
            }
            Ok(TurnOutcome::NeedsApproval { call, row_id, command }) => {
                let seq = NEXT_PENDING_SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
                let call_id = format!("pending-approval-{seq}");
                let record = PendingApprovalRecord {
                    session_id: session_id.to_owned(),
                    call_id: call_id.clone(),
                    tool: call.name.clone(),
                    kind: kind_wire(&call.name).to_owned(),
                    args_json: call.args_json.clone(),
                    command: Some(command.clone()),
                    continuation: Some(PendingContinuation { row_id, model: model.to_owned(), mode, context_files: context_files.to_vec() }),
                };
                if let Ok(mut pending) = state.lock_pending_approvals() {
                    pending.insert(session_id.to_owned(), record);
                }
                state.persist_pending_approvals();
                SendResult {
                    status: "needs_approval".to_owned(),
                    text: None,
                    pending_approval: Some(PendingApproval {
                        call_id,
                        prompt: format!("Run {}?", call.name),
                        detail: command,
                        tool: call.name.clone(),
                        kind: kind_wire(&call.name).to_owned(),
                    }),
                }
            }
            Ok(TurnOutcome::MaxStepsExceeded) => {
                let text = "Paused at the Agent’s per-turn work budget. Completed edits and tool results are saved above. Ask Agent to continue from here.".to_owned();
                sessions.complete_assistant(session_id, &text, None, "now");
                SendResult {
                    status: "max_steps".to_owned(),
                    text: Some(text),
                    pending_approval: None,
                }
            }
            Ok(TurnOutcome::Cancelled) => SendResult {
                // No completion appended for the cancellation itself.
                status: "cancelled".to_owned(),
                text: None,
                pending_approval: None,
            },
            Err(TurnError::UnknownThread(_)) => {
                sessions.clear_reserved_assistant_for(session_id);
                sessions.clear_reserved_assistant();
                drop(sessions);
                if request_cancel.is_none() { state.end_cancellation(session_id); }
                return Err("session not found".to_owned());
            }
            Err(TurnError::Model(message)) => {
                // Persist the failure as a visible assistant row so it
                // survives the frontend's post-send refetch (which
                // would otherwise wipe a purely client-side error row).
                // Cap the persisted detail: gateway errors are already
                // summarized, but no model error may dump pages of raw
                // provider HTML into the transcript (2026-12-12 shot).
                let mut detail: String = message.chars().take(500).collect();
                if message.chars().count() > 500 {
                    detail.push('…');
                }
                sessions.complete_assistant(
                    session_id,
                    &format!("Something went wrong: {detail}"),
                    None,
                    "now",
                );
                SendResult {
                    status: "error".to_owned(),
                    text: Some(detail),
                    pending_approval: None,
                }
            }
        };
        // Drop any still-pending reservation (no-op if consumed).
        sessions.clear_reserved_assistant_for(session_id);
        sessions.clear_reserved_assistant();
        // Host status: approval stop = waiting on user; else settled.
        sessions.set_session_status(session_id, if result.status == "needs_approval" { "waiting" } else { "done" });
        let after = sessions.messages(session_id);
        if let Some(new) = after.get(before..) {
            canvas_result::record(&mut sessions, session_id, &ctx.cwd, new);
        }
        let after = sessions.messages(session_id);
        let new_messages = if after.len() > before {
            after[before..].to_vec()
        } else {
            Vec::new()
        };
        (result, new_messages, events)
    };
    let previous_rows = sessions.messages(session_id).len().saturating_sub(new_messages.len());
    state.lock_sessions()?.merge_turn(session_id, sessions, previous_rows);
    if request_cancel.is_none() { state.end_cancellation(session_id); }
    state.persist()?;
    Ok(TurnRun {
        result,
        new_messages,
        events,
    })
}

pub(super) fn bounded_refs(references: Option<Vec<FileReference>>) -> Vec<FileReference> {
    references.unwrap_or_default().into_iter().take(4).collect()
}

pub(super) fn parse_mode(value: &str) -> Result<TurnMode, String> {
    TurnMode::parse(value).ok_or_else(|| "unsupported agent mode".to_owned())
}

/// Send one user message and run the turn to completion. Validates
/// the session/`cwd` before any model call, builds the gateway
/// client (the only model provider; the cookie is fetched here on
/// the async side), then runs the turn on a blocking thread. After
/// a chainable turn settles, queued follow-ups chain as subsequent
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
    mode: Option<String>,
    cwd: String,
    context_files: Option<Vec<FileReference>>,
    plan_build: Option<PlanBuildRequest>,
) -> Result<SendResult, String> {
    let turn_mode = mode.as_deref().map(parse_mode).transpose()?.unwrap_or_default();
    let request = TurnRequest::acquire(agent_state.inner(), &session_id)?;
    if agent_state.lock_pending_approvals()?.contains_key(&session_id) {
        return Err("Resolve the pending command before sending another message.".to_owned());
    }
    drive_turns(app, agent_state, api_state, session_id, Some(text), model, turn_mode, cwd, None, request.cancellation(), bounded_refs(context_files), plan_build).await
}

/// Decide a pending tool call by host-minted ID and continue the same conversation.
#[tauri::command]
pub async fn agent_decide_approval(
    app: AppHandle,
    agent_state: State<'_, AgentState>,
    api_state: State<'_, crate::api::AppState>,
    session_id: String,
    call_id: String,
    decision: String,
) -> Result<SendResult, String> {
    let approved = match decision.as_str() {
        "once" | "session" | "sandbox-session" => true,
        "decline" => false,
        _ => return Err("Unsupported command approval decision.".to_owned()),
    };
    let request = TurnRequest::acquire(agent_state.inner(), &session_id)?;
    let record = pending_record(agent_state.inner(), &session_id, &call_id)?;
    let continuation = record.continuation.as_ref().ok_or("Approval has no associated turn.")?;
    if matches!(decision.as_str(), "session" | "sandbox-session") {
        if !continuation.mode.permits_mutations() {
            return Err("This turn cannot run commands.".into());
        }
        let command = record.command.as_ref().ok_or("Approval has no command.")?;
        let mut all = agent_state.session_permissions.lock().map_err(|error| error.to_string())?;
        let permissions = all.entry(session_id.clone()).or_default();
        if decision == "sandbox-session" {
            permissions.run_in_sandbox = true;
        } else if permissions.commands.len() < 64 {
            permissions.commands.insert(command.clone());
        } else {
            return Err("This conversation already has 64 command approvals.".into());
        }
    }
    let model = (!continuation.model.is_empty()).then(|| continuation.model.clone());
    let mode = continuation.mode;
    let context_files = continuation.context_files.clone();
    drive_turns(
        app, agent_state, api_state, session_id, None, model, mode, String::new(),
        Some((record, approved)), request.cancellation(), context_files, None,
    ).await
}

#[allow(clippy::too_many_arguments)]
async fn drive_turns(
    app: AppHandle,
    agent_state: State<'_, AgentState>,
    api_state: State<'_, crate::api::AppState>,
    session_id: String,
    mut next_text: Option<String>,
    mut next_model: Option<String>,
    mut turn_mode: TurnMode,
    cwd: String,
    mut approval: Option<(PendingApprovalRecord, bool)>,
    cancel: TurnCancel,
    mut context_files: Vec<FileReference>,
    mut plan_build: Option<PlanBuildRequest>,
) -> Result<SendResult, String> {
    // Fail fast on a missing root; a fresh session bind persists
    // now so it survives even if the turn later fails to start.
    let (resolved_root, newly_bound) = resolve_send_cwd(agent_state.inner(), &session_id, &cwd)?;
    let context_root = agent_state.lock_sessions()?.session_root(&session_id).map(|_| resolved_root);
    if newly_bound {
        agent_state.persist()?;
    }
    // The gateway cookie is fetched here (async) and handed to the
    // blocking client as an owned header string. It is never logged.
    let cookie_header =
        sessions::session_cookie_header(api_state.inner(), Some(&app), "/api/agent/turn")
            .await;
    let model_input_limits = sessions::model_input_limits(api_state.inner(), &app).await;
    let backend = api_state.inner().backend.clone();
    let spill_dir = crate::agent::files::journal_dir(&app)
        .ok()
        .map(|d| crate::agent::spill::spill_dir_for(&d));

    let mut chained: usize = 0;
    loop {
        // Reserve the final assistant id before streaming; deltas and
        // the final `Message` upsert the same row under this id.
        let reserved_id = {
            let mut sessions = agent_state.lock_sessions()?;
            if sessions.engine().get(&session_id).is_none() {
                return Err("session not found".to_owned());
            }
            sessions.reserve_assistant_for(&session_id)
        };
        // Build the blocking HTTP client INSIDE spawn_blocking:
        // building a reqwest blocking client on a Tokio runtime
        // worker deadlocks.
        let (activity_tx, activity_rx) = std::sync::mpsc::channel::<HostAgentEvent>();
        let drain_app = app.clone();
        let turn_app = app.clone();
        let tap_message_id = reserved_id.clone();
        let drain_handle = std::thread::spawn(move || {
            while let Ok(event) = activity_rx.recv() {
                let _ = drain_app.emit(AGENT_EVENT, event);
            }
        });
        let turn_text = next_text.take();
        let plan_build_turn = plan_build.take();
        let decision = approval.take();
        let ctx_model_turn = resolve_ctx_model(next_model.clone());
        let state_clone = agent_state.inner().clone();
        let session_for_turn = session_id.clone();
        let model_turn = next_model.clone();
        let backend_turn = backend.clone();
        let cookie_turn = cookie_header.clone();
        let cwd_turn = cwd.clone();
        let spill_turn = spill_dir.clone();
        let mode_turn = turn_mode;
        let turn_cancel = cancel.clone();
        let context_root_for_turn = context_root.clone();
        let references = std::mem::take(&mut context_files);
        let skill_prompt = if decision.is_some() && turn_text.is_none() {
            use redchats_protocol::Message;
            agent_state.lock_sessions()?.messages(&session_id).into_iter().rev()
                .find_map(|message| match message {
                    Message::User { text, .. } => Some(text),
                    _ => None,
                })
        } else {
            turn_text.clone()
        };
        let home = turn_app.path().home_dir().ok();
        let model_input_limits = model_input_limits.clone();
        let joined = tauri::async_runtime::spawn_blocking(move || {
            let project_context = project_context::collect(
                context_root_for_turn.as_deref(), home.as_deref(), &references,
                skill_prompt.as_deref().unwrap_or_default(),
            ).map(std::sync::Arc::new);
            let factory = {
                let model = model_turn.clone();
                let backend = backend_turn.clone();
                let cookie = cookie_turn.clone();
                let cwd = cwd_turn.clone();
                let context = project_context.clone();
                let input_limits = model_input_limits.clone();
                let cancel = turn_cancel.clone();
                move |model_id: &str| client::build_client(
                    if model_id.is_empty() { model.clone() } else { Some(model_id.to_owned()) },
                    backend.clone(), cookie.clone(), Some(cwd.clone()), context.clone(), input_limits.clone(), None, cancel.clone(),
                )
            };
            let context_observer: client::gateway::agent_turn::ContextObserver = {
                let tx = activity_tx.clone();
                let session_id = session_for_turn.clone();
                let mut last = None;
                Box::new(move |compaction: client::gateway::agent_turn::ContextCompaction| {
                    if last == Some(compaction) {
                        return;
                    }
                    last = Some(compaction);
                    let _ = tx.send(HostAgentEvent::ContextCompacted {
                        session_id: session_id.clone(),
                        older_turns: compaction.older_turns,
                        tool_rounds: compaction.tool_rounds,
                        carried_notes: compaction.carried_notes,
                    });
                })
            };
            let requested_task = turn_text.as_deref().and_then(|text| {
                project_context.as_ref()?.requested_task(text, mode_turn)
            });
            let client_box = client::build_client(
                model_turn,
                backend_turn,
                cookie_turn,
                Some(cwd_turn.clone()),
                project_context,
                model_input_limits,
                Some(context_observer),
                turn_cancel.clone(),
            )?;
            let mut tap_client = DeltaTapClient {
                inner: client_box,
                tx: activity_tx.clone(),
                session_id: session_for_turn.clone(),
                message_id: tap_message_id,
                plan_mode: mode_turn == TurnMode::Plan,
                propose_plan: mode_turn == TurnMode::Code,
                requested_task,
                app: Some(turn_app.clone()),
                reasoning_rounds: 0,
            };
            let observe = |message: &Message| {
                let event = dto::event_for_message(&session_for_turn, message);
                let _ = activity_tx.send(event);
                emit::emit_file_change(&turn_app, message);
            };
            run_turn_inner_with_mode(
                &state_clone,
                &session_for_turn,
                turn_text.as_deref(),
                &ctx_model_turn,
                &cwd_turn,
                &mut tap_client,
                spill_turn,
                Some(&factory),
                mode_turn,
                Some(&observe),
                decision,
                Some(&turn_cancel),
                &references,
                home.as_deref(),
                plan_build_turn.as_ref(),
            )
        })
        .await
        .map_err(|error| format!("turn task failed to join: {error}"));
        // Join guarantees every live delta preceded the final upserts.
        let _ = drain_handle.join();
        let run = joined.and_then(|result| result);
        if run.is_err() && let Ok(mut sessions) = agent_state.lock_sessions() {
            sessions.clear_reserved_assistant_for(&session_id);
        }
        // Cancelled or failed-to-start turns may not have a final row.
        if !run.as_ref().is_ok_and(|run| run.new_messages.iter().any(|message| {
            matches!(message, Message::Assistant { id, .. } if id == &reserved_id)
        })) {
            let _ = app.emit(AGENT_EVENT, HostAgentEvent::AssistantDraftReset {
                session_id: session_id.clone(),
                message_id: reserved_id,
            });
        }
        let run = run?;
        emit::emit_run_events(&app, &session_id, &run);
        if cancel.is_cancelled() {
            return Ok(run.result);
        }
        // Chain the next queued follow-up, if any, as a subsequent
        // turn in this invocation (fresh cancel flag inside
        // `run_turn_inner`); otherwise return this turn's result.
        match super::queue::advance_follow_up(
            agent_state.inner(),
            &session_id,
            &run.result.status,
            chained,
        )? {
            Some(queued) => {
                chained += 1;
                next_text = Some(queued.text);
                context_files = queued.context_files;
                turn_mode = queued.mode.unwrap_or(turn_mode);
                if queued.model.is_some() {
                    next_model = queued.model;
                }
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
