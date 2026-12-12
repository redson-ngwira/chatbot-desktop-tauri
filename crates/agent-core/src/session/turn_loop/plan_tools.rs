//! Host-gated plan tools for the turn loop: `switch_mode`
//! (model-proposed Code → Plan switch) and `todo_write` (plan
//! build to-do tracking). Extracted from `run_impl` for the
//! file-size ratchet; both are intercepted before generic dispatch.

use super::*;

/// Execute a `todo_write` call on an active plan build: validate
/// against the Build segment's to-dos (the source of truth for
/// texts), persist statuses to the saved plan via the host, then
/// replace the Build segment in place. Text mismatches are skipped
/// and reported, never silently applied to the wrong item.
pub(super) fn handle_todo_write(
    service: &mut SessionService,
    ctx: &TurnContext,
    model: &dyn ModelClient,
    call: &ToolCallReq,
    observer: Option<&ToolObserver<'_>>,
) -> Result<String, String> {
    let info = ctx.plan_build.as_ref()
        .ok_or("todo_write is only available while building a plan; no plan build is active in this turn.")?;
    let args: serde_json::Value = serde_json::from_str(&call.args_json)
        .map_err(|_| "todo_write requires a JSON object argument.".to_owned())?;
    let items = args.get("todos").and_then(serde_json::Value::as_array)
        .ok_or("todo_write requires a \"todos\" array.")?;
    let current = service.messages(&ctx.thread_id).into_iter().rev()
        .find_map(|message| match message {
            Message::Build { id, todos, .. } if id == info.build_id => Some(todos),
            _ => None,
        })
        .ok_or("The plan build header is missing from this transcript.")?;
    let normalize = |raw: &str| -> Result<String, String> {
        match raw.trim().to_ascii_lowercase().replace('_', "-").as_str() {
            "pending" => Ok("pending".to_owned()),
            "in-progress" | "inprogress" | "running" => Ok("in-progress".to_owned()),
            "completed" | "done" => Ok("completed".to_owned()),
            other => Err(format!("unknown todo status {other:?}; use pending, in_progress, or completed.")),
        }
    };
    let mut updated = current.clone();
    let mut applied: Vec<(usize, String)> = Vec::new();
    let mut notes: Vec<String> = Vec::new();
    for (index, item) in items.iter().enumerate() {
        let Some(entry) = updated.get_mut(index) else {
            notes.push(format!("todo {} does not exist (plan has {} to-dos); ignored.", index + 1, updated.len()));
            continue;
        };
        let wanted = item.get("content").or_else(|| item.get("text")).and_then(serde_json::Value::as_str);
        if let Some(wanted) = wanted && wanted.trim() != entry.text.trim() {
            notes.push(format!("todo {} text {:?} does not match the plan's {:?}; status left unchanged.", index + 1, wanted.trim(), entry.text));
            continue;
        }
        let status = item.get("status").and_then(serde_json::Value::as_str)
            .ok_or("each todo needs a \"status\".")?;
        let status = normalize(status)?;
        entry.status = status.clone();
        applied.push((index, status));
    }
    if !info.plan_id.is_empty() && !applied.is_empty() {
        let pairs: Vec<(usize, &str)> = applied.iter().map(|(index, status)| (*index, status.as_str())).collect();
        model.apply_plan_todos(&info.plan_id, &pairs)?;
    }
    let segment = Message::Build {
        id: info.build_id.clone(),
        plan_id: info.plan_id.clone(),
        title: info.title.clone(),
        todos: updated.clone(),
    };
    service.engine_mut().replace_message(&ctx.thread_id, protocol_message_to_record(segment.clone()));
    if let Some(observe) = observer {
        observe(&segment);
    }
    let done = updated.iter().filter(|todo| todo.status == "completed").count();
    let mut text = format!("Successfully updated TODOs: {done}/{} completed.", updated.len());
    if !notes.is_empty() {
        text.push(' ');
        text.push_str(&notes.join(" "));
    }
    Ok(text)
}

/// Execute a `switch_mode` proposal: persist the proposed card,
/// block on the host gate (user decision or host timeout), settle
/// the same segment in place, and — on Switch — flip the live mode
/// so later rounds run read-only with Plan guidance. The standard
/// settle path still appends the tool row, which is what makes the
/// call/result pair reconstructable in later gateway transcripts.
pub(super) fn handle_switch_mode(
    service: &mut SessionService,
    ctx: &TurnContext,
    live_mode: &mut crate::session::TurnMode,
    model: &mut dyn ModelClient,
    call: &ToolCallReq,
    row_id: &str,
    observer: Option<&ToolObserver<'_>>,
) -> Result<String, String> {
    if *live_mode != crate::session::TurnMode::Code {
        return Err("switch_mode only proposes switching from Code mode to Plan mode; this turn is already read-only.".into());
    }
    let args: serde_json::Value = serde_json::from_str(&call.args_json)
        .map_err(|_| "switch_mode requires a JSON object argument.".to_owned())?;
    let target = args.get("target_mode_id").and_then(serde_json::Value::as_str).unwrap_or_default();
    if target != "plan" {
        return Err("switch_mode currently only supports target_mode_id \"plan\".".into());
    }
    let reason = args.get("explanation").and_then(serde_json::Value::as_str)
        .unwrap_or_default().trim().to_owned();
    let segment_id = format!("mode-switch-{row_id}");
    let proposed = Message::ModeSwitch {
        id: segment_id.clone(),
        state: "proposed".to_owned(),
        reason: reason.clone(),
        target: "plan".to_owned(),
    };
    append_tool_message(service, ctx, observer, proposed).map_err(|error| error.to_string())?;
    let settle = |service: &mut SessionService, state: &str| {
        let settled = Message::ModeSwitch {
            id: segment_id.clone(),
            state: state.to_owned(),
            reason: reason.clone(),
            target: "plan".to_owned(),
        };
        service.engine_mut().replace_message(&ctx.thread_id, protocol_message_to_record(settled.clone()));
        if let Some(observe) = observer {
            observe(&settled);
        }
    };
    match model.decide_mode_switch(&ctx.thread_id, &reason) {
        Ok(crate::client::ModeSwitchDecision::Switch) => {
            settle(service, "switched");
            *live_mode = crate::session::TurnMode::Plan;
            model.set_turn_mode(crate::session::TurnMode::Plan);
            Ok("Switched to Plan mode. This turn is now read-only: inspect the workspace, ask clarifying questions if choices would shape the build, otherwise write the plan. Do not edit files or run commands.".into())
        }
        Ok(crate::client::ModeSwitchDecision::Skip) => {
            settle(service, "skipped");
            Ok("The user skipped switching to Plan mode. Continue in Code mode and build the task directly; do not propose switching again this turn.".into())
        }
        Err(error) => {
            settle(service, "skipped");
            Err(error)
        }
    }
}

pub(super) fn start_tool(
    call: &ToolCallReq,
    ctx: &TurnContext,
    round: usize,
    sequence: u64,
    observer: Option<&ToolObserver<'_>>,
    events: &mut Vec<TurnEvent>,
) -> (String, String) {
    events.push(TurnEvent::ToolStarted { name: call.name.clone() });
    let id = format!("tool-{}-{sequence}-r{round}", ctx.turn_id);
    let call_id = call.id.clone().filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| format!("call-{}-{sequence}", ctx.turn_id));
    if let Some(observe) = observer {
        let mut row = tool_message(&id, &call_id, call, "running", String::new());
        if let Message::Tool { args_json, .. } = &mut row {
            *args_json = None;
        }
        observe(&row);
    }
    (id, call_id)
}

/// Finish a cancelled turn at a loop seam. No assistant completion
/// is appended (the model never produced a final answer); tool rows
/// already recorded earlier in the turn remain in the transcript.
pub(super) fn cancelled(events: &mut Vec<TurnEvent>) -> Result<TurnOutcome, TurnError> {
    events.push(TurnEvent::Cancelled);
    Ok(TurnOutcome::Cancelled)
}

/// Append one protocol tool message through the engine (the
/// protocol<->record conversion stays in `session::convert`).
pub(super) fn append_tool_message(
    service: &mut SessionService,
    ctx: &TurnContext,
    observer: Option<&ToolObserver<'_>>,
    message: Message,
) -> Result<(), TurnError> {
    let record = protocol_message_to_record(message.clone());
    if service
        .engine_mut()
        .append_message(&ctx.thread_id, record, "now")
    {
        if let Some(observe) = observer {
            observe(&message);
        }
        Ok(())
    } else {
        Err(TurnError::UnknownThread(ctx.thread_id.clone()))
    }
}
