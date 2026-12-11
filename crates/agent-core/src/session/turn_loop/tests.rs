//! Turn-loop tests against a `ScriptedModel` and temp workspace
//! roots. No live model or network is involved.

use std::path::PathBuf;

use redchats_config::AgentConfig;
use redchats_execpolicy_rules::Policy;
use redchats_protocol::Message;

use crate::client::{ModelReply, ScriptedModel, ToolCallReq};
use crate::guardian::Guardian;
use crate::session::{ApprovalMode, SessionService, TurnContext};
use crate::tools::handlers::{ToolHandlers, temp_root};

use super::{TurnEvent, TurnOutcome, run_turn};

mod cancel;
mod delta;

struct Fixture {
    service: SessionService,
    ctx: TurnContext,
    root: PathBuf,
    handlers: ToolHandlers,
    guardian: Guardian,
    policy: Policy,
}

fn fixture(tag: &str, allowlist: &[&str]) -> Fixture {
    let mut service = SessionService::new();
    let session = service.create("Chat", "now", None);
    let root = temp_root(tag);
    let ctx = service.begin_turn(
        &session.id,
        "test-model",
        ApprovalMode::AutoReview,
        root.clone(),
    );
    let handlers = ToolHandlers::new(root.clone()).expect("handlers");
    let guardian = Guardian::from_config(&AgentConfig {
        allowlist: allowlist.iter().map(|s| (*s).to_owned()).collect(),
        ..AgentConfig::default()
    });
    let policy = guardian.policy.clone();
    Fixture {
        service,
        ctx,
        root,
        handlers,
        guardian,
        policy,
    }
}

impl Fixture {
    fn run(
        &mut self,
        user_text: &str,
        model: &mut ScriptedModel,
        max_steps: usize,
    ) -> (TurnOutcome, Vec<TurnEvent>) {
        let mut events = Vec::new();
        let outcome = run_turn(
            &mut self.service,
            &self.ctx,
            user_text,
            model,
            &self.handlers,
            &self.guardian,
            &self.policy,
            max_steps,
            &mut events,
        )
        .expect("run_turn");
        (outcome, events)
    }

    fn messages(&self) -> Vec<Message> {
        self.service.messages(&self.ctx.thread_id)
    }

    fn cleanup(&self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

fn text_reply(text: &str) -> ModelReply {
    ModelReply {
        text: text.to_owned(),
        tool_calls: Vec::new(),
    }
}

fn tool_reply(name: &str, args_json: &str) -> ModelReply {
    ModelReply {
        text: String::new(),
        tool_calls: vec![ToolCallReq {
            name: name.to_owned(),
            args_json: args_json.to_owned(),
            id: None,
        }],
    }
}

/// Streamed assistant pieces, in emission order.
fn delta_texts(events: &[TurnEvent]) -> Vec<String> {
    events
        .iter()
        .filter_map(|event| match event {
            TurnEvent::AssistantDelta { text } => Some(text.clone()),
            _ => None,
        })
        .collect()
}

fn tool_message_at(messages: &[Message], index: usize) -> (String, String, String) {
    match &messages[index] {
        Message::Tool {
            id,
            verb,
            target,
            stat,
            detail,
            ..
        } => (
            id.clone(),
            format!("{verb}:{target}"),
            format!(
                "{}:{}",
                stat.as_deref().unwrap_or(""),
                detail.as_deref().unwrap_or("")
            ),
        ),
        other => panic!("message {index} is not a tool message: {other:?}"),
    }
}

#[test]
fn no_tool_reply_completes_and_persists_user_and_assistant() {
    let mut fx = fixture("complete", &[]);
    let mut model = ScriptedModel::new(vec![text_reply("hello back")]);

    let (outcome, events) = fx.run("hi there", &mut model, 4);

    assert_eq!(
        outcome,
        TurnOutcome::Completed {
            text: "hello back".to_owned()
        }
    );
    assert_eq!(
        fx.messages(),
        vec![
            Message::User {
                mode: Some("code".into()),
                id: "user-1".into(),
                text: "hi there".into(),
            },
            Message::Assistant {
                id: "assistant-2".into(),
                text: "hello back".into(),
                thought_label: None,
                thought_body: None,
                worked_label: None,
            },
        ]
    );
    assert!(matches!(
        events.first(),
        Some(TurnEvent::Started { turn_id: 1 })
    ));
    assert_eq!(delta_texts(&events), ["hello back"]);
    assert!(matches!(events.last(), Some(TurnEvent::Finished { text }) if text == "hello back"));
    assert_eq!(model.calls(), 1);
    fx.cleanup();
}

#[test]
fn read_file_tool_call_executes_then_second_reply_completes() {
    let mut fx = fixture("read-tool", &[]);
    std::fs::write(fx.root.join("notes.txt"), "alpha\nbeta\n").unwrap();
    let mut model = ScriptedModel::new(vec![
        tool_reply("read_file", r#"{"path":"notes.txt"}"#),
        text_reply("read it"),
    ]);

    let (outcome, events) = fx.run("read notes", &mut model, 4);

    assert_eq!(
        outcome,
        TurnOutcome::Completed {
            text: "read it".to_owned()
        }
    );
    let messages = fx.messages();
    assert_eq!(messages.len(), 3, "{messages:?}");
    let (id, verb_target, stat_detail) = tool_message_at(&messages, 1);
    assert_eq!(id, "tool-1-1-r1");
    assert_eq!(verb_target, "Read:notes.txt");
    assert_eq!(stat_detail, "done:Lines 1–2:\nalpha\nbeta");
    assert!(matches!(messages[2], Message::Assistant { .. }));

    // The second model round saw the tool result in its history.
    assert_eq!(model.calls(), 2);
    let second_history = &model.seen_histories()[1];
    assert!(
        second_history.iter().any(|message| matches!(
            message,
            Message::Tool {
                stat: Some(stat),
                detail: Some(detail),
                ..
            } if stat == "done" && detail.contains("alpha")
        )),
        "{second_history:?}"
    );
    assert!(matches!(
        events.as_slice(),
        [
            TurnEvent::Started { turn_id: 1 },
            TurnEvent::ToolStarted { name },
            TurnEvent::ToolFinished { name: name2, stat },
            TurnEvent::AssistantDelta { text },
            TurnEvent::Finished { .. },
        ] if name == "read_file" && name2 == "read_file" && stat == "done" && text == "read it"
    ));
    fx.cleanup();
}

#[test]
fn handler_error_is_reported_and_turn_continues() {
    let mut fx = fixture("handler-error", &[]);
    let mut model = ScriptedModel::new(vec![
        tool_reply("read_file", r#"{"path":"missing.txt"}"#),
        text_reply("recovered"),
    ]);

    let (outcome, _) = fx.run("read missing", &mut model, 4);

    assert_eq!(
        outcome,
        TurnOutcome::Completed {
            text: "recovered".to_owned()
        }
    );
    let (_, _, stat_detail) = tool_message_at(&fx.messages(), 1);
    assert!(stat_detail.starts_with("error:"), "{stat_detail}");
    assert!(stat_detail.contains("not found"), "{stat_detail}");
    fx.cleanup();
}

#[test]
fn unknown_tool_is_reported_and_turn_continues() {
    let mut fx = fixture("unknown-tool", &[]);
    let mut model = ScriptedModel::new(vec![tool_reply("frobnicate", r#"{}"#), text_reply("ok")]);

    let (outcome, _) = fx.run("frobnicate please", &mut model, 4);

    assert_eq!(
        outcome,
        TurnOutcome::Completed {
            text: "ok".to_owned()
        }
    );
    let (_, _, stat_detail) = tool_message_at(&fx.messages(), 1);
    assert!(stat_detail.starts_with("error:"), "{stat_detail}");
    assert!(stat_detail.contains("unknown tool"), "{stat_detail}");
    fx.cleanup();
}

#[test]
fn shell_touch_needs_approval_and_does_not_run() {
    let mut fx = fixture("touch-approval", &["echo"]);
    let mut model = ScriptedModel::new(vec![tool_reply(
        "shell",
        r#"{"command":"touch marker.txt"}"#,
    )]);

    let (outcome, events) = fx.run("touch a marker", &mut model, 4);

    assert_eq!(
        outcome,
        TurnOutcome::NeedsApproval {
            call: ToolCallReq {
                name: "shell".to_owned(),
                args_json: r#"{"command":"touch marker.txt"}"#.to_owned(),
                id: None,
            },
            row_id: "tool-1-1-r1".to_owned(),
            command: "touch marker.txt".to_owned(),
        }
    );
    assert!(
        !fx.root.join("marker.txt").exists(),
        "touch must not have executed"
    );
    let messages = fx.messages();
    assert_eq!(messages.len(), 2, "{messages:?}");
    let (_, verb_target, stat_detail) = tool_message_at(&messages, 1);
    assert_eq!(verb_target, "Ran:touch marker.txt");
    assert!(stat_detail.starts_with("needs approval:"), "{stat_detail}");
    assert!(events.iter().any(|event| matches!(
        event,
        TurnEvent::ApprovalRequested { name, command }
            if name == "shell" && command == "touch marker.txt"
    )));
    fx.cleanup();
}

#[test]
fn shell_rm_needs_approval_and_does_not_run() {
    let mut fx = fixture("rm-approval", &[]);
    std::fs::write(fx.root.join("victim.txt"), "precious\n").unwrap();
    let mut model = ScriptedModel::new(vec![tool_reply("shell", r#"{"command":"rm victim.txt"}"#)]);

    let (outcome, _) = fx.run("delete victim", &mut model, 4);

    assert!(
        matches!(outcome, TurnOutcome::NeedsApproval { .. }),
        "{outcome:?}"
    );
    assert_eq!(
        std::fs::read_to_string(fx.root.join("victim.txt")).unwrap(),
        "precious\n",
        "rm must not have executed"
    );
    fx.cleanup();
}

#[test]
fn shell_forbidden_is_an_error_and_turn_continues() {
    let mut fx = fixture("shell-forbidden", &[]);
    let mut model = ScriptedModel::new(vec![
        tool_reply("shell", r#"{"command":"rm -rf /"}"#),
        text_reply("understood"),
    ]);

    let (outcome, _) = fx.run("wipe it", &mut model, 4);

    assert_eq!(
        outcome,
        TurnOutcome::Completed {
            text: "understood".to_owned()
        }
    );
    let (_, _, stat_detail) = tool_message_at(&fx.messages(), 1);
    assert!(stat_detail.starts_with("error:forbidden:"), "{stat_detail}");
    fx.cleanup();
}

#[test]
fn shell_echo_allowlisted_via_guardian_executes() {
    let mut fx = fixture("echo-allowlisted", &["echo"]);
    let mut model = ScriptedModel::new(vec![
        tool_reply("shell", r#"{"command":"echo hello-turn"}"#),
        text_reply("ran it"),
    ]);

    let (outcome, _) = fx.run("say hello", &mut model, 4);

    assert_eq!(
        outcome,
        TurnOutcome::Completed {
            text: "ran it".to_owned()
        }
    );
    let (_, verb_target, stat_detail) = tool_message_at(&fx.messages(), 1);
    assert_eq!(verb_target, "Ran:echo hello-turn");
    assert_eq!(stat_detail, "done:hello-turn\n");
    // The executed detail is also what round two presented.
    let second_history = &model.seen_histories()[1];
    assert!(second_history.iter().any(|message| matches!(
        message,
        Message::Tool { detail: Some(detail), .. } if detail.contains("hello-turn")
    )));
    fx.cleanup();
}

#[test]
fn max_steps_exceeded_without_completion_or_extra_message() {
    let mut fx = fixture("max-steps", &[]);
    std::fs::write(fx.root.join("notes.txt"), "data\n").unwrap();
    let mut model = ScriptedModel::new(vec![
        tool_reply("read_file", r#"{"path":"notes.txt"}"#),
        tool_reply("read_file", r#"{"path":"notes.txt"}"#),
        tool_reply("read_file", r#"{"path":"notes.txt"}"#),
    ]);

    let (outcome, events) = fx.run("keep reading", &mut model, 2);

    assert_eq!(outcome, TurnOutcome::MaxStepsExceeded);
    assert_eq!(model.calls(), 2, "only max_steps model rounds ran");
    let messages = fx.messages();
    // User + two tool results; no assistant completion appended.
    assert_eq!(messages.len(), 3, "{messages:?}");
    assert!(
        messages
            .iter()
            .all(|message| !matches!(message, Message::Assistant { .. })),
        "{messages:?}"
    );
    assert!(
        !events
            .iter()
            .any(|event| matches!(event, TurnEvent::Finished { .. })),
        "{events:?}"
    );
    fx.cleanup();
}

#[test]
fn write_then_read_round_trip_through_turns() {
    let mut fx = fixture("write-read", &[]);
    let mut model = ScriptedModel::new(vec![
        tool_reply(
            "write_file",
            r#"{"path":"out/result.txt","content":"written by turn"}"#,
        ),
        tool_reply("read_file", r#"{"path":"out/result.txt"}"#),
        text_reply("done"),
    ]);

    let (outcome, _) = fx.run("write then read", &mut model, 4);

    assert!(
        matches!(outcome, TurnOutcome::Completed { .. }),
        "{outcome:?}"
    );
    assert_eq!(
        std::fs::read_to_string(fx.root.join("out/result.txt")).unwrap(),
        "written by turn"
    );
    let messages = fx.messages();
    let (_, _, read_stat) = tool_message_at(&messages, 2);
    assert_eq!(read_stat, "done:Lines 1–1:\nwritten by turn");
    fx.cleanup();
}

#[test]
fn uncapped_turn_consumes_steering_and_finishes_after_the_old_limit() {
    let mut f = fixture("steer-long-turn", &[]);
    let replies = (0..12)
        .map(|_| tool_reply("list_files", r#"{"path":"."}"#))
        .chain([text_reply("Finished")])
        .collect::<Vec<_>>();
    let mut model = ScriptedModel::new(replies);
    let poll_count = std::cell::Cell::new(0);
    let steer = || {
        let polls = poll_count.get() + 1;
        poll_count.set(polls);
        (polls == 2).then(|| "Include the config directory".to_owned())
    };
    let result = super::run_turn_observed(
        &mut f.service, &f.ctx, Some("Inspect the workspace"), &mut model,
        &f.handlers, &f.guardian, &f.policy, None, &mut Vec::new(), None, 0,
        &super::TurnCancel::default(), None, None, None, Some(&steer),
    ).expect("run turn");
    assert_eq!(result, TurnOutcome::Completed { text: "Finished".into() });
    assert_eq!(model.calls(), 13);
    let messages = f.messages();
    assert!(matches!(&messages[2], Message::User { text, .. } if text == "Include the config directory"));
    assert_eq!(messages.iter().filter(|message| matches!(message, Message::User { .. })).count(), 2);
    f.cleanup();
}
