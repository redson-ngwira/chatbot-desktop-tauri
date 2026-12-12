//! Turn-loop core: model rounds + tool execution loop.

use std::time::{Duration, Instant};

use super::*;

#[allow(clippy::too_many_arguments)]
#[expect(
    clippy::too_many_lines,
    reason = "one loop: splitting the batch dispatch would scatter cancel/sequence state"
)]
pub(super) fn run_turn_impl(
    service: &mut SessionService,
    ctx: &TurnContext,
    user_text: Option<&str>,
    model: &mut dyn ModelClient,
    handlers: &ToolHandlers,
    guardian: &Guardian,
    policy: &Policy,
    max_steps: Option<usize>,
    events: &mut Vec<TurnEvent>,
    factory: Option<&ModelClientFactory>,
    depth: u8,
    cancel: &TurnCancel,
    before_edit: Option<&BeforeEditHook>,
    observer: Option<&ToolObserver<'_>>,
    edit_observer: Option<&EditObserver<'_>>,
    steering: Option<&SteeringHook<'_>>,
) -> Result<TurnOutcome, TurnError> {
    if let Some(text) = user_text {
        if !service.append_user_with_mode(&ctx.thread_id, text, "now", ctx.mode.user_label().map(str::to_owned)) {
            return Err(TurnError::UnknownThread(ctx.thread_id.clone()));
        }
        if let Some(observe) = observer
            && let Some(message) = service.messages(&ctx.thread_id).last()
        {
            observe(message);
        }
    } else if service.engine().get(&ctx.thread_id).is_none() {
        return Err(TurnError::UnknownThread(ctx.thread_id.clone()));
    }
    events.push(TurnEvent::Started {
        turn_id: ctx.turn_id,
    });
    // Measured turn timing for the transcript's thought/worked rows
    // (Cursor "Thought · 7s" / "Worked for 1m 9s"): real elapsed
    // time only, stamped on the completing assistant message.
    let turn_started = Instant::now();
    model.set_turn_mode(ctx.mode);
    if cancel.is_cancelled() {
        return cancelled(events);
    }

    let mut registry = ToolRegistry::new();
    for spec in builtin_specs() {
        // Built-in specs are unique by construction.
        let _ = registry.register(spec);
    }
    let mut specs = registry.list();
    specs.retain(|spec| dispatch::mode_policy::permits(ctx.mode, &spec.name));

    let mut tool_seq: u64 = 0;
    let mut subagents = if user_text.is_some() {
        0
    } else {
        service.messages(&ctx.thread_id).iter().rev()
            .take_while(|message| !matches!(message, Message::User { .. }))
            .filter(|message| matches!(message, Message::Tool { name: Some(name), .. } if name == "task"))
            .count()
    };
    if subagents >= MAX_SUBAGENTS_PER_TURN {
        specs.retain(|spec| spec.name != "task");
    }
    let mut next_steering = None;
    let mut round = 0;
    loop {
        round += 1;
        if max_steps.is_some_and(|limit| round > limit) {
            return Ok(TurnOutcome::MaxStepsExceeded);
        }
        // Deterministic seams only: in-flight work is not preempted.
        if cancel.is_cancelled() {
            return cancelled(events);
        }
        if let Some(text) = next_steering.take().or_else(|| steering.and_then(|take| take())) {
            let message = Message::User {
                id: format!("steer-{}-{round}", ctx.turn_id),
                text,
                mode: ctx.mode.user_label().map(str::to_owned),
            };
            append_tool_message(service, ctx, observer, message)?;
        }
        let history = service.messages(&ctx.thread_id);
        let mut round_specs = specs.clone();
        if ctx.mode.permits_mutations() && model.can_start_dev_server() {
            round_specs.push(ToolSpec {
                name: START_DEV_SERVER.into(),
                description: "Start the project's development server on an explicit local port and open Browser after it responds.".into(),
                input_schema_json: r#"{"type":"object","properties":{"program":{"type":"string"},"args":{"type":"array","items":{"type":"string"}},"port":{"type":"integer","minimum":1024,"maximum":65535},"directory":{"type":"string"}},"required":["program","port"],"additionalProperties":false}"#.into(),
            });
        }
        if model.can_inspect_preview() {
            round_specs.push(ToolSpec {
                name: INSPECT_PREVIEW.to_owned(),
                description: "Inspect the local browser page the user shared with this conversation.".to_owned(),
                input_schema_json: r#"{"type":"object","properties":{},"additionalProperties":false}"#.to_owned(),
            });
            if ctx.mode.permits_mutations() {
                round_specs.push(ToolSpec {
                    name: INTERACT_WITH_PREVIEW.to_owned(),
                    description: "Request an approved local route, reload, click, or text input in the connected browser.".to_owned(),
                    input_schema_json: r#"{"type":"object","properties":{"action":{"type":"string","enum":["click","type","navigate","reload"]},"snapshot":{"type":"integer"},"element":{"type":"integer"},"text":{"type":"string","maxLength":200},"path":{"type":"string","maxLength":512}},"required":["action","snapshot"],"additionalProperties":false}"#.to_owned(),
                });
            }
        }
        // Streaming seam: each reported piece becomes an
        // AssistantDelta immediately, before this round's finish.
        let round_started = Instant::now();
        let reply = {
            let mut on_delta = |text: String| {
                events.push(TurnEvent::AssistantDelta { text });
            };
            model
                .complete_streaming(&history, &round_specs, &mut on_delta)
        };
        // Cancel during the round stops before dispatching its tools.
        if cancel.is_cancelled() {
            return cancelled(events);
        }
        let reply = reply.map_err(TurnError::Model)?;
        if reply.tool_calls.is_empty() {
            next_steering = steering.and_then(|take| take());
            if next_steering.is_some() { continue; }
            let text = reply.text;
            let thought_label = thought_label_for(round_started.elapsed());
            let worked_label = worked_label_for(turn_started.elapsed());
            if !service.complete_assistant_labeled(
                &ctx.thread_id,
                &text,
                Some(thought_label.as_str()),
                worked_label.as_deref(),
                "now",
            ) {
                return Err(TurnError::UnknownThread(ctx.thread_id.clone()));
            }
            events.push(TurnEvent::Finished { text: text.clone() });
            return Ok(TurnOutcome::Completed { text });
        }
        let mut pending_parallel = None;
        for (index, call) in reply.tool_calls.iter().enumerate() {
            if pending_parallel.is_none() && cancel.is_cancelled() {
                return cancelled(events);
            }
            tool_seq += 1;
            let ((id, call_id), prepared) = match pending_parallel.take() {
                Some((keys, outcome)) => (keys, Some(outcome)),
                None => (start_tool(call, ctx, round, tool_seq, observer, events), None),
            };
            let mut applied_edit = None;
            let mut browser_url = None;
            let next_task = reply.tool_calls.get(index + 1).filter(|next| next.name == "task");
            let outcome = if let Some(outcome) = prepared {
                outcome
            } else if ctx.mode.permits_mutations()
                && depth == 0
                && factory.is_some()
                && call.name == "task"
                && subagents + 2 <= MAX_SUBAGENTS_PER_TURN
                && let Some(next) = next_task
            {
                let next_keys = start_tool(next, ctx, round, tool_seq + 1, observer, events);
                let runtime = TaskRuntime { handlers, guardian, policy, factory, depth, cancel };
                let [first, second] = dispatch_task_pair([call, next], service, ctx, &runtime);
                pending_parallel = Some((next_keys, second));
                subagents += 2;
                specs.retain(|spec| spec.name != "task");
                first
            } else if call.name == INSPECT_PREVIEW {
                let empty_object = serde_json::from_str::<serde_json::Value>(&call.args_json)
                    .is_ok_and(|value| value.as_object().is_some_and(|object| object.is_empty()));
                if !empty_object {
                    DispatchOutcome::Error("Browser inspection takes an empty argument object.".into())
                } else if !round_specs.iter().any(|spec| spec.name == INSPECT_PREVIEW) {
                    DispatchOutcome::Error("No browser preview was shared for this request.".into())
                } else {
                    match model.inspect_preview() {
                        Ok(output) => DispatchOutcome::Done(output),
                        Err(error) => DispatchOutcome::Error(error),
                    }
                }
            } else if call.name == START_DEV_SERVER {
                if !round_specs.iter().any(|spec| spec.name == START_DEV_SERVER) {
                    DispatchOutcome::Error("This turn cannot start a development server.".into())
                } else {
                    match model.start_dev_server(&ctx.cwd, &call.args_json, cancel) {
                        Ok(result) => {
                            browser_url = Some(result.url);
                            DispatchOutcome::Done(result.detail)
                        }
                        Err(error) => DispatchOutcome::Error(error),
                    }
                }
            } else if call.name == INTERACT_WITH_PREVIEW {
                if !round_specs.iter().any(|spec| spec.name == INTERACT_WITH_PREVIEW) {
                    DispatchOutcome::Error("Preview interaction is unavailable in this turn.".into())
                } else {
                    match model.interact_with_preview(&call.args_json, cancel) {
                        Ok(output) => DispatchOutcome::Done(output),
                        Err(error) => DispatchOutcome::Error(error),
                    }
                }
            } else if call.name == "task" && subagents >= MAX_SUBAGENTS_PER_TURN {
                DispatchOutcome::Error("This turn has reached its subagent limit.".to_owned())
            } else {
                if call.name == "task" {
                    subagents += 1;
                    if subagents == MAX_SUBAGENTS_PER_TURN {
                        specs.retain(|spec| spec.name != "task");
                    }
                }
                dispatch_tool(
                    call,
                    handlers,
                    guardian,
                    policy,
                    &registry,
                    service,
                    ctx,
                    factory,
                    depth,
                    events,
                    cancel,
                    before_edit,
                    &mut applied_edit,
                )
            };
            match outcome {
                DispatchOutcome::Done(output) => {
                    let mut message = tool_message(
                        &id, &call_id, call, "done", handlers.spill_or_truncate(&output),
                    );
                    if let Some(edit) = applied_edit {
                        edit_preview::attach(&edit, &mut message, edit_observer);
                    }
                    append_tool_message(service, ctx, observer, message)?;
                    if let Some(url) = browser_url {
                        append_tool_message(service, ctx, observer, Message::BrowserArtifact {
                            id: format!("{id}-preview"),
                            title: "Development preview".into(),
                            url,
                        })?;
                    }
                    events.push(TurnEvent::ToolFinished {
                        name: call.name.clone(),
                        stat: "done".to_owned(),
                    });
                }
                DispatchOutcome::Error(detail) => {
                    append_tool_message(
                        service,
                        ctx,
                        observer,
                        tool_message(
                            &id,
                            &call_id,
                            call,
                            "error",
                            handlers.spill_or_truncate(&detail),
                        ),
                    )?;
                    events.push(TurnEvent::ToolFinished {
                        name: call.name.clone(),
                        stat: "error".to_owned(),
                    });
                }
                DispatchOutcome::Forbidden { reason } => {
                    let detail = handlers.spill_or_truncate(&format!("forbidden: {reason}"));
                    append_tool_message(
                        service,
                        ctx,
                        observer,
                        tool_message(&id, &call_id, call, "error", detail),
                    )?;
                    events.push(TurnEvent::ToolFinished {
                        name: call.name.clone(),
                        stat: "error".to_owned(),
                    });
                }
                DispatchOutcome::NeedsApproval { command, reason } => {
                    append_tool_message(
                        service,
                        ctx,
                        observer,
                        tool_message(
                            &id,
                            &call_id,
                            call,
                            "needs approval",
                            handlers.spill_or_truncate(&reason),
                        ),
                    )?;
                    events.push(TurnEvent::ToolFinished {
                        name: call.name.clone(),
                        stat: "needs approval".to_owned(),
                    });
                    events.push(TurnEvent::ApprovalRequested {
                        name: call.name.clone(),
                        command: command.clone(),
                    });
                    return Ok(TurnOutcome::NeedsApproval { call: call.clone(), row_id: id, command });
                }
            }
        }
        if cancel.is_cancelled() {
            return cancelled(events);
        }
    }
}

fn start_tool(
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
fn cancelled(events: &mut Vec<TurnEvent>) -> Result<TurnOutcome, TurnError> {
    events.push(TurnEvent::Cancelled);
    Ok(TurnOutcome::Cancelled)
}

/// Cursor's thought meta line from a measured model-round duration:
/// sub-second rounds read "Thought briefly", longer ones carry the
/// elapsed time ("Thought 7s", "Thought 1m 9s").
fn thought_label_for(elapsed: Duration) -> String {
    match format_duration(elapsed) {
        Some(duration) => format!("Thought {duration}"),
        None => "Thought briefly".to_owned(),
    }
}

/// Whole-turn duration for the "Worked for …" row; sub-second turns
/// omit the row entirely instead of showing a zero.
fn worked_label_for(elapsed: Duration) -> Option<String> {
    format_duration(elapsed)
}

fn format_duration(elapsed: Duration) -> Option<String> {
    let secs = elapsed.as_secs();
    if secs < 1 {
        return None;
    }
    let (mins, rem) = (secs / 60, secs % 60);
    if mins == 0 {
        Some(format!("{secs}s"))
    } else if rem == 0 {
        Some(format!("{mins}m"))
    } else {
        Some(format!("{mins}m {rem}s"))
    }
}

/// Append one protocol tool message through the engine (the
/// protocol<->record conversion stays in `session::convert`).
fn append_tool_message(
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

#[cfg(test)]
mod label_tests {
    use std::time::Duration;

    use super::{format_duration, thought_label_for, worked_label_for};

    #[test]
    fn thought_label_uses_briefly_under_a_second_then_elapsed() {
        assert_eq!(thought_label_for(Duration::from_millis(400)), "Thought briefly");
        assert_eq!(thought_label_for(Duration::from_secs(7)), "Thought 7s");
        assert_eq!(thought_label_for(Duration::from_secs(69)), "Thought 1m 9s");
        assert_eq!(thought_label_for(Duration::from_secs(120)), "Thought 2m");
    }

    #[test]
    fn worked_label_omits_subsecond_turns() {
        assert_eq!(worked_label_for(Duration::from_millis(10)), None);
        assert_eq!(worked_label_for(Duration::from_secs(21)).as_deref(), Some("21s"));
        assert_eq!(format_duration(Duration::from_secs(61)).as_deref(), Some("1m 1s"));
    }
}
