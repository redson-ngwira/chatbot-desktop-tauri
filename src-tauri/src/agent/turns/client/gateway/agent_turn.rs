//! Server-owned agent-turn transport (`POST /api/agent/turn`) for
//! the gateway client: the transcript builder + reply parser
//! (re-exported through `mapping` for call-site compatibility;
//! implementation split from `mapping.rs` for the file-size
//! ratchet) and the client's agent-turn round. The backend owns
//! the system prompt and tool definitions; this module only
//! rebuilds the transcript from protocol history, posts it with
//! the Rust-held session cookie, and parses the reply preserving
//! server call ids.

use std::collections::HashSet;
use std::time::Duration;

use redchats_agent_core::client::ModelReply;
use redchats_protocol::Message;
use redchats_tools::ToolSpec;
use serde_json::{Value, json};

use super::mapping::parse_agent_turn_response;
use super::context_notes::{ContextNotes, MAX_NOTE_BYTES};
use super::turn_stream::{MAX_FRAME_BYTES, MEDIA_TYPE, read_turn_stream};
use super::{GatewayConversationClient, error_detail, retryable};
use crate::agent::turns::project_context::ProjectContext;

// --- server-owned agent turn (`POST /api/agent/turn`) ---

/// Backend transcript caps (`DesktopContext` in
/// `../backend/internal/inference/desktop.go`): at most 80 entries
/// and 200,000 bytes counted as content + toolId + per-call
/// id/name/arguments; no single content over 64,000 bytes.
pub(crate) const AGENT_TURN_MAX_ENTRIES: usize = 80;
pub(crate) const AGENT_TURN_MAX_TOTAL_BYTES: usize = 200_000;
pub(crate) const AGENT_TURN_MAX_CONTENT_BYTES: usize = 64_000;
const AGENT_TURN_MAX_CALLS: usize = 8;
/// The only tool names the backend transcript validator accepts
/// (base and conditional definitions).
const AGENT_TURN_ALLOWED_NAMES: [&str; 13] = [
    "list_files",
    "read_file",
    "search_files",
    "write_file",
    "edit_file",
    "run_command",
    "run_project_check",
    "run_project_command",
    "create_directory",
    "task",
    "inspect_browser_preview",
    "interact_with_browser_preview",
    "start_dev_server",
];

pub(super) fn cap_atom_bytes(text: &str, max: usize) -> String {
    if text.len() <= max {
        return text.to_owned();
    }
    let mut end = max.saturating_sub(3); // room for the ellipsis
    while end > 0 && !text.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}…", &text[..end])
}

fn entry_cost(entry: &Value) -> usize {
    let text_len = |value: &Value, field: &str| {
        value
            .get(field)
            .and_then(Value::as_str)
            .map(str::len)
            .unwrap_or(0)
    };
    let calls = entry
        .get("calls")
        .and_then(Value::as_array)
        .map(|calls| {
            calls
                .iter()
                .map(|call| {
                    ["arguments", "id", "name"]
                        .iter()
                        .map(|field| text_len(call, field))
                        .sum::<usize>()
                })
                .sum::<usize>()
        })
        .unwrap_or(0);
    text_len(entry, "content") + text_len(entry, "toolId") + calls
}

/// One projected transcript segment: a single user/assistant entry,
/// or a whole tool group (synthesised assistant `calls` entry plus
/// its matching tool results). Groups are dropped or kept whole —
/// a calls entry is never separated from its results.
enum Proj {
    Entry(Value),
    Group(Vec<Value>),
}

/// Validate one consecutive tool-row group and project it to
/// `[assistant{calls}, tool...]` entries echoing the stored call
/// identity verbatim. Rejects legacy rows (no call fields),
/// non-server tool names, invalid/oversized arguments, duplicate
/// ids, and groups over the backend's 8-call cap.
fn tool_group_entries(rows: &[&Message], seen: &HashSet<String>) -> Result<Vec<Value>, String> {
    if rows.len() > AGENT_TURN_MAX_CALLS {
        return Err(format!(
            "tool group has {} calls (max {AGENT_TURN_MAX_CALLS})",
            rows.len()
        ));
    }
    let mut calls: Vec<Value> = Vec::new();
    let mut tools: Vec<Value> = Vec::new();
    let mut local: HashSet<&str> = HashSet::new();
    for row in rows {
        let Message::Tool {
            call_id,
            name,
            args_json,
            target,
            detail,
            stat,
            ..
        } = row
        else {
            return Err("non-tool row in tool group".to_owned());
        };
        let id = call_id
            .as_deref()
            .filter(|value| !value.trim().is_empty())
            .ok_or_else(|| "tool row missing callId".to_owned())?;
        if id.len() > 200 {
            return Err(format!("tool call id over 200 bytes: {id}"));
        }
        if !local.insert(id) || seen.contains(id) {
            return Err(format!("duplicate tool call id: {id}"));
        }
        let name = name
            .as_deref()
            .filter(|value| AGENT_TURN_ALLOWED_NAMES.contains(value))
            .ok_or_else(|| {
                format!(
                    "tool name not in server catalogue: {}",
                    name.as_deref().unwrap_or("<missing>")
                )
            })?;
        let args = args_json
            .as_deref()
            .ok_or_else(|| "tool row missing argsJson".to_owned())?;
        if args.len() > AGENT_TURN_MAX_CONTENT_BYTES || !args.trim_start().starts_with('{') {
            return Err(format!("tool arguments invalid or oversized for call {id}"));
        }
        match serde_json::from_str::<Value>(args) {
            Ok(Value::Object(_)) => {}
            _ => {
                return Err(format!(
                    "tool arguments are not a JSON object for call {id}"
                ));
            }
        }
        calls.push(json!({"id": id, "name": name, "arguments": args}));
        let content = cap_atom_bytes(
            detail
                .as_deref()
                .filter(|d| !d.is_empty())
                .unwrap_or(target),
            AGENT_TURN_MAX_CONTENT_BYTES,
        );
        let mut tool = json!({"role": "tool", "content": content, "toolId": id});
        if matches!(stat.as_deref(), Some("error" | "needs approval")) {
            tool["failed"] = json!(true);
        }
        tools.push(tool);
    }
    let mut entries = vec![json!({"role": "assistant", "content": "", "calls": calls})];
    entries.extend(tools);
    Ok(entries)
}

fn flush_tool_group(
    pending: &mut Vec<&Message>,
    units: &mut Vec<Proj>,
    seen: &mut HashSet<String>,
    trailing: bool,
) -> Result<(), String> {
    if pending.is_empty() {
        return Ok(());
    }
    let rows = std::mem::take(pending);
    match tool_group_entries(&rows, seen) {
        Ok(entries) => {
            for entry in &entries {
                if let Some(id) = entry.get("toolId").and_then(Value::as_str) {
                    seen.insert(id.to_owned());
                }
            }
            units.push(Proj::Group(entries));
            Ok(())
        }
        // Legacy/invalid group mid-history: drop the whole segment
        // (it loses no prompt; surrounding entries stay valid).
        // A trailing invalid group holds fresh tool results — fail
        // the turn honestly rather than silently dropping them.
        Err(reason) if trailing => Err(format!(
            "invalid tool history at end of transcript: {reason}"
        )),
        Err(_) => Ok(()),
    }
}

/// Newly stored tool rows include the model round that issued their calls.
/// Older rows did not record that boundary.
fn tool_round(message: &Message) -> Option<(&str, &str)> {
    let Message::Tool { id, .. } = message else { return None };
    let (turn, call_and_round) = id.strip_prefix("tool-")?.split_once('-')?;
    let (call, round) = call_and_round.split_once("-r")?;
    let numeric = |value: &str| !value.is_empty() && value.bytes().all(|byte| byte.is_ascii_digit());
    (numeric(turn) && numeric(call) && numeric(round)).then_some((turn, round))
}

/// Build a backend-valid `/api/agent/turn` transcript from protocol
/// history. Pure. Rules mirror `DesktopContext`: first entry user,
/// ≤80 entries / ≤200k counted bytes (oldest complete groups
/// dropped first), every call completed by its tool result, last
/// entry never assistant. Each recorded model round becomes one
/// synthesised assistant entry (`content: ""`, stored calls echoed
/// verbatim) followed by its tool results. Final assistant rows pass
/// through (thoughts/diffs
/// are not sent) and trailing finals are stripped. Legacy tool
/// rows without call identity drop their whole group mid-history
/// and fail the build at the end (see `flush_tool_group`).
pub fn agent_turn_transcript(history: &[Message]) -> Result<Vec<Value>, String> {
    transcript_with_budget(history, AGENT_TURN_MAX_TOTAL_BYTES).map(|(messages, _)| messages)
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(crate) struct ContextCompaction {
    pub(crate) older_turns: usize,
    pub(crate) tool_rounds: usize,
    pub(crate) carried_notes: bool,
}

pub(crate) type ContextObserver = Box<dyn FnMut(ContextCompaction) + Send>;

fn transcript_with_budget(history: &[Message], max_bytes: usize) -> Result<(Vec<Value>, ContextCompaction), String> {
    let mut units: Vec<Proj> = Vec::new();
    let mut pending: Vec<&Message> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    let newest_user = history.iter().rposition(|message| matches!(message, Message::User { .. }));
    for (index, message) in history.iter().enumerate() {
        match message {
            Message::Tool { .. } => {
                if let Some(previous) = pending.last()
                    && tool_round(previous) != tool_round(message)
                {
                    let current_turn = newest_user.is_some_and(|user_index| index > user_index);
                    flush_tool_group(&mut pending, &mut units, &mut seen, current_turn)?;
                }
                pending.push(message);
            }
            Message::User { text, .. } => {
                flush_tool_group(&mut pending, &mut units, &mut seen, false)?;
                if !text.trim().is_empty() {
                    let content = if Some(index) == newest_user {
                        text.to_owned()
                    } else {
                        cap_atom_bytes(text, AGENT_TURN_MAX_CONTENT_BYTES)
                    };
                    units.push(Proj::Entry(json!({"role": "user", "content": content})));
                }
            }
            Message::Assistant { text, .. } => {
                flush_tool_group(&mut pending, &mut units, &mut seen, false)?;
                // Persisted error rows are local artifacts, never model context.
                if !text.starts_with("Something went wrong:") {
                    let content = cap_atom_bytes(text, AGENT_TURN_MAX_CONTENT_BYTES);
                    units.push(Proj::Entry(
                        json!({"role": "assistant", "content": content}),
                    ));
                }
            }
            Message::Plan { .. }
            | Message::FilesChanged { .. }
            | Message::CanvasArtifact { .. }
            | Message::BrowserArtifact { .. } => {
                flush_tool_group(&mut pending, &mut units, &mut seen, false)?;
            }
        }
    }
    flush_tool_group(&mut pending, &mut units, &mut seen, true)?;
    let mut entries: Vec<Value> = units
        .into_iter()
        .flat_map(|unit| match unit {
            Proj::Entry(entry) => vec![entry],
            Proj::Group(group) => group,
        })
        .collect();
    // A trailing final assistant can never be the last backend entry.
    while entries.last().is_some_and(|e| {
        e.get("role").and_then(Value::as_str) == Some("assistant") && e.get("calls").is_none()
    }) {
        entries.pop();
    }
    let Some(first_user) = entries
        .iter()
        .position(|e| e.get("role").and_then(Value::as_str) == Some("user"))
    else {
        return Err("no user message to start the transcript".to_owned());
    };
    entries.drain(..first_user);
    let mut total = entries.iter().map(entry_cost).sum::<usize>();
    let mut compaction = ContextCompaction::default();
    if entries.len() > AGENT_TURN_MAX_ENTRIES || total > max_bytes {
        let mut notes = ContextNotes::default();
        let mut first = 0;
        let target_bytes = max_bytes - MAX_NOTE_BYTES.min(max_bytes / 4);
        // Advance a cursor over whole turns. Drain once: a long thread
        // should not shift or recount the remaining transcript per turn.
        while entries.len() - first > AGENT_TURN_MAX_ENTRIES || total > target_bytes {
            let Some(next) = entries[first + 1..].iter()
                .position(|entry| entry["role"].as_str() == Some("user"))
                .map(|offset| first + 1 + offset)
            else { break };
            let omitted = &entries[first..next];
            total -= omitted.iter().map(entry_cost).sum::<usize>();
            notes.remember(omitted);
            compaction.older_turns += 1;
            first = next;
        }
        entries.drain(..first);
        // Sole remaining turn: drop old tool rounds, preserving the
        // latest results so the model cannot retry already-run work
        // simply because the current response did not fit.
        while entries.len() > AGENT_TURN_MAX_ENTRIES || total > max_bytes {
            let Some(start) = entries.iter().position(|e| e.get("calls").is_some()) else { break };
            let mut end = start + 1;
            while entries.get(end).is_some_and(|e| e["role"].as_str() == Some("tool")) {
                end += 1;
            }
            if !entries[end..].iter().any(|e| e.get("calls").is_some()) {
                break;
            }
            let omitted = &entries[start..end];
            total -= omitted.iter().map(entry_cost).sum::<usize>();
            notes.remember(omitted);
            compaction.tool_rounds += 1;
            entries.drain(start..end);
        }
        compaction.carried_notes = notes.attach(&mut entries[0], max_bytes.saturating_sub(total));
        total = entries.iter().map(entry_cost).sum::<usize>();
    }
    let valid = !entries.is_empty()
        && entries.len() <= AGENT_TURN_MAX_ENTRIES
        && total <= max_bytes
        && entries[0].get("role").and_then(Value::as_str) == Some("user")
        && entries
            .last()
            .and_then(|e| e.get("role"))
            .and_then(Value::as_str)
            != Some("assistant")
        && entries.iter().all(|e| {
            e.get("role").and_then(Value::as_str) == Some("tool")
                || e.get("content")
                    .and_then(Value::as_str)
                    .map(str::len)
                    .unwrap_or(0)
                    <= AGENT_TURN_MAX_CONTENT_BYTES
        });
    if !valid {
        if max_bytes < AGENT_TURN_MAX_TOTAL_BYTES && total > max_bytes {
            return Err("The latest request and tool results exceed the selected model's estimated input budget. Shorten the request, remove attachments, or switch models.".to_owned());
        }
        return Err(
            "transcript exceeds backend limits (80 entries / 200k bytes / 64k per message); \
             start a smaller task"
                .to_owned(),
        );
    }
    Ok((entries, compaction))
}

/// `POST /api/agent/turn` request body: the strict DTO only —
/// `{model, messages, projectContext, createDirectory}`. The
/// server owns the system prompt and tool definitions; no client
/// `tools`/`system` fields exist. Enable the existing directory tool
/// flag only when the local turn advertises that capability.
pub(crate) fn agent_turn_request(
    model: &str,
    history: &[Message],
    create_directory: bool,
    project_context: Option<&ProjectContext>,
    model_budget: Option<usize>,
) -> Result<(Value, ContextCompaction), String> {
    let (messages, compaction) = transcript_with_budget(
        history, model_budget.unwrap_or(AGENT_TURN_MAX_TOTAL_BYTES).min(AGENT_TURN_MAX_TOTAL_BYTES),
    )?;
    Ok((json!({
        "model": model,
        "messages": messages,
        "projectContext": project_context,
        "createDirectory": create_directory,
    }), compaction))
}

impl GatewayConversationClient {
    async fn resolve_agent_model(&mut self, cookie: &reqwest::header::HeaderValue) -> Option<String> {
        if let Some(model) = self.model.clone().or_else(|| self.resolved_model.clone()) {
            return Some(model);
        }
        let response = self.agent_http.get(format!("{}/api/session", self.backend))
            .header(reqwest::header::COOKIE, cookie.clone()).send().await.ok()?;
        if !response.status().is_success() {
            return None;
        }
        let bytes = read_bounded_body(response, MAX_FRAME_BYTES + 1).await.ok()?;
        if bytes.len() > MAX_FRAME_BYTES {
            return None;
        }
        let session: Value = serde_json::from_slice(&bytes).ok()?;
        self.resolved_model = crate::agent::sessions::models_from_session_value(&session)
            .into_iter().find(|model| model.unavailable.is_none()).map(|model| model.id);
        self.resolved_model.clone()
    }

    /// One signed-in agent-turn round. Any backend rejection
    /// (including HTTP 400 transcript validation) surfaces as the
    /// model's error string — the turn loop records it as a model
    /// error row. There is deliberately no ephemeral/conversation
    /// fallback here (that path cannot run tools) and no retry
    /// beyond bounded retries for transient failures and short throttling.
    pub(super) async fn agent_turn_round(
        &mut self,
        history: &[Message],
        tools: &[ToolSpec],
        cookie: &reqwest::header::HeaderValue,
        on_delta: &mut dyn FnMut(String),
    ) -> Result<ModelReply, String> {
        let model = self.resolve_agent_model(cookie).await
            .ok_or("No configured coding model is available. Sign in or choose a model.")?;
        let create_directory = tools.iter().any(|tool| tool.name == "create_directory");
        let read_only = !tools.iter().any(|tool| tool.name == "edit_file");
        let worktree_worker = self.mode == redchats_agent_core::session::TurnMode::WorktreeWorker;
        let delegation = tools.iter().any(|tool| tool.name == "task");
        let preview_inspection = tools.iter().any(|tool| tool.name == "inspect_browser_preview");
        let preview_interaction = tools.iter().any(|tool| tool.name == "interact_with_browser_preview");
        let dev_server = tools.iter().any(|tool| tool.name == "start_dev_server");
        let project_context = self.project_context.as_deref();
        let model_budget = self.model_input_limits.transcript_budget(&model, project_context.map_or(0, ProjectContext::input_bytes));
        let (body, compaction) = agent_turn_request(&model, history, create_directory, project_context, model_budget)
            .map_err(|error| format!("gateway agent turn error: {error}"))?;
        if compaction != ContextCompaction::default()
            && let Some(observe) = self.context_observer.as_mut()
        {
            observe(compaction);
        }
        let url = format!("{}/api/agent/turn", self.backend);
        let mut attempt = 0u32;
        let mut retried_throttle = false;
        loop {
            attempt += 1;
            let mut request = self
                .agent_http
                .post(&url)
                .header(reqwest::header::COOKIE, cookie.clone())
                .header(reqwest::header::ACCEPT, MEDIA_TYPE)
                .json(&body);
            if read_only {
                request = request.header("X-Redchats-Desktop-Tool-Mode", "read-only");
            }
            if worktree_worker {
                request = request.header("X-Redchats-Desktop-Tool-Mode", "worktree");
            }
            if delegation {
                let mode = if self.mode == redchats_agent_core::session::TurnMode::Multitask { "worktrees" } else { "1" };
                request = request.header("X-Redchats-Desktop-Delegation", mode);
            }
            if preview_interaction {
                request = request.header("X-Redchats-Desktop-Preview", "interact");
            } else if preview_inspection {
                request = request.header("X-Redchats-Desktop-Preview", "1");
            }
            if dev_server {
                request = request.header("X-Redchats-Desktop-Dev-Server", "1");
            }
            let response = match request.send().await {
                Ok(response) => response,
                Err(error) => {
                    if attempt < 2 {
                        tokio::time::sleep(Duration::from_secs(1)).await;
                        continue;
                    }
                    return Err(format!("gateway agent turn request failed: {error}"));
                }
            };
            let status = response.status();
            let is_stream = response.headers().get(reqwest::header::CONTENT_TYPE)
                .and_then(|value| value.to_str().ok())
                .and_then(|value| value.split(';').next())
                .is_some_and(|value| value.trim().eq_ignore_ascii_case(MEDIA_TYPE));
            if !status.is_success() {
                if status == reqwest::StatusCode::TOO_MANY_REQUESTS && !retried_throttle
                    && let Some(seconds) = response.headers().get(reqwest::header::RETRY_AFTER)
                        .and_then(|value| value.to_str().ok())
                        .and_then(|value| value.parse::<u64>().ok())
                        .filter(|seconds| (1..=60).contains(seconds))
                {
                    retried_throttle = true;
                    drop(response);
                    tokio::time::sleep(Duration::from_secs(seconds)).await;
                    continue;
                }
                if attempt < 2 && status != reqwest::StatusCode::TOO_MANY_REQUESTS
                    && (retryable(status) || status == reqwest::StatusCode::CONFLICT) {
                    tokio::time::sleep(Duration::from_secs(1)).await;
                    continue;
                }
                let bytes = read_bounded_body(response, 8_192).await.unwrap_or_default();
                let value: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
                let detail = error_detail(&value, &String::from_utf8_lossy(&bytes));
                return Err(format!(
                    "gateway agent turn failed: HTTP {status}: {detail}"
                ));
            }
            if is_stream {
                // Once the server starts a stream, never replay the round.
                return read_turn_stream(response, on_delta).await;
            }
            let bytes = read_bounded_body(response, MAX_FRAME_BYTES + 1).await
                .map_err(|error| format!("gateway agent turn reply read failed: {error}"))?;
            if bytes.len() > MAX_FRAME_BYTES {
                return Err("The Agent response exceeded the frame size limit.".to_owned());
            }
            let value: Value = serde_json::from_slice(&bytes)
                .map_err(|error| format!("gateway agent turn error: reply is not JSON: {error}"))?;
            let reply = parse_agent_turn_response(&value)?;
            // Non-streaming reply: the tap pattern emits the whole
            // content as a single delta, exactly as the
            // conversation JSON path does. Honest, not fake-live.
            if !reply.text.is_empty() {
                on_delta(reply.text.clone());
            }
            return Ok(reply);
        }
    }
}

async fn read_bounded_body(mut response: reqwest::Response, limit: usize) -> Result<Vec<u8>, reqwest::Error> {
    let mut bytes = Vec::new();
    while bytes.len() < limit {
        let Some(chunk) = response.chunk().await? else { break };
        let count = chunk.len().min(limit - bytes.len());
        bytes.extend_from_slice(&chunk[..count]);
    }
    Ok(bytes)
}
