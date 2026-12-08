//! Streaming-delta turn-loop tests, split from `tests.rs` by the
//! file-size ratchet (Rust ≤ 450 lines). Shares the parent module's
//! fixture/helpers via `super::`.

use redchats_protocol::Message;

use crate::client::{ModelClient, ScriptedModel};
use crate::session::turn_loop::run_turn_ext;

use super::{TurnEvent, TurnOutcome, delta_texts, fixture, text_reply, tool_reply};

#[test]
fn streaming_deltas_surface_as_assistant_delta_in_order() {
    let mut fx = fixture("streaming-deltas", &[]);
    let mut model = ScriptedModel::with_deltas(
        vec![text_reply("Hello")],
        vec![vec!["Hel".into(), "lo".into()]],
    );
    let (outcome, events) = fx.run("stream please", &mut model, 4);
    assert_eq!(
        outcome,
        TurnOutcome::Completed {
            text: "Hello".into()
        }
    );
    assert_eq!(delta_texts(&events), ["Hel", "lo"]);
    // Deltas land before the round's Finished event.
    assert!(matches!(
        &events[events.len() - 2],
        TurnEvent::AssistantDelta { .. }
    ));
    assert!(matches!(events.last(), Some(TurnEvent::Finished { .. })));
    fx.cleanup();
}

#[test]
fn non_streaming_scripted_emits_one_delta_with_full_text() {
    let mut fx = fixture("non-streaming-delta", &[]);
    // Old constructor: no scripted batches, so the trait default
    // reports the whole reply as a single delta.
    let mut model = ScriptedModel::new(vec![text_reply("whole answer")]);
    let (outcome, events) = fx.run("plain please", &mut model, 4);
    assert_eq!(
        outcome,
        TurnOutcome::Completed {
            text: "whole answer".into()
        }
    );
    assert_eq!(delta_texts(&events), ["whole answer"]);
    fx.cleanup();
}

#[test]
fn task_spawns_child_session_and_returns_its_reply() {
    let mut fx = fixture("subagent-basic", &[]);
    let factory = || -> Result<Box<dyn ModelClient + Send>, String> {
        Ok(Box::new(ScriptedModel::new(vec![text_reply(
            "child result-42",
        )])))
    };
    let mut parent = ScriptedModel::new(vec![
        tool_reply(
            "task",
            r#"{"prompt":"do the child job","description":"child job"}"#,
        ),
        text_reply("parent final"),
    ]);
    let mut events = Vec::new();
    let outcome = run_turn_ext(
        &mut fx.service,
        &fx.ctx,
        "delegate please",
        &mut parent,
        &fx.handlers,
        &fx.guardian,
        &fx.policy,
        4,
        &mut events,
        Some(&factory),
        0,
    )
    .unwrap();
    assert_eq!(
        outcome,
        TurnOutcome::Completed {
            text: "parent final".into()
        }
    );
    // Parent tool result carries the child's final reply.
    let msgs = fx.service.messages(&fx.ctx.thread_id);
    assert!(
        msgs.iter().any(|m| matches!(
            m,
            Message::Tool { detail: Some(d), .. } if d.contains("child result-42")
        )),
        "parent tool result must carry child reply: {msgs:?}"
    );
    // Child session persisted with its own user+assistant exchange.
    let sessions = fx.service.list();
    let child = sessions
        .iter()
        .find(|s| s.title == "child job")
        .expect("child session exists");
    let child_msgs = fx.service.messages(&child.id);
    assert_eq!(child_msgs.len(), 2);
    assert!(matches!(&child_msgs[1], Message::Assistant { text, .. } if text == "child result-42"));
    fx.cleanup();
}

#[test]
fn task_depth_limit_refuses_grandchildren() {
    let mut fx = fixture("subagent-depth", &[]);
    // Every spawned level answers with another task call first,
    // then a plain final reply.
    let factory = || -> Result<Box<dyn ModelClient + Send>, String> {
        Ok(Box::new(ScriptedModel::new(vec![
            tool_reply("task", r#"{"prompt":"again"}"#),
            text_reply("level done"),
        ])))
    };
    let mut parent = ScriptedModel::new(vec![
        tool_reply("task", r#"{"prompt":"go","description":"child job"}"#),
        text_reply("top done"),
    ]);
    let mut events = Vec::new();
    let outcome = run_turn_ext(
        &mut fx.service,
        &fx.ctx,
        "delegate recursively",
        &mut parent,
        &fx.handlers,
        &fx.guardian,
        &fx.policy,
        6,
        &mut events,
        Some(&factory),
        0,
    )
    .unwrap();
    assert_eq!(
        outcome,
        TurnOutcome::Completed {
            text: "top done".into()
        }
    );
    // Parent + child + grandchild = 3 sessions; the grandchild's
    // own task attempt was refused by the depth cap.
    assert_eq!(fx.service.list().len(), 3);
    let sessions = fx.service.list();
    let grandchild = sessions
        .iter()
        .find(|s| s.title == "Subagent")
        .expect("grandchild session exists");
    let gc_msgs = fx.service.messages(&grandchild.id);
    assert!(
        gc_msgs.iter().any(|m| matches!(
            m,
            Message::Tool { detail: Some(d), stat: Some(s), .. }
            if s == "error" && d.contains("depth limit")
        )),
        "grandchild task must hit the depth cap: {gc_msgs:?}"
    );
    fx.cleanup();
}

#[test]
fn task_without_factory_is_an_honest_error() {
    let mut fx = fixture("subagent-nofactory", &[]);
    let mut parent = ScriptedModel::new(vec![
        tool_reply("task", r#"{"prompt":"go"}"#),
        text_reply("ok"),
    ]);
    let mut events = Vec::new();
    let outcome = run_turn_ext(
        &mut fx.service,
        &fx.ctx,
        "delegate please",
        &mut parent,
        &fx.handlers,
        &fx.guardian,
        &fx.policy,
        4,
        &mut events,
        None,
        0,
    )
    .unwrap();
    assert_eq!(
        outcome,
        TurnOutcome::Completed { text: "ok".into() }
    );
    let msgs = fx.service.messages(&fx.ctx.thread_id);
    assert!(msgs.iter().any(|m| matches!(
        m,
        Message::Tool { detail: Some(d), .. } if d.contains("no model client factory")
    )));
    fx.cleanup();
}
