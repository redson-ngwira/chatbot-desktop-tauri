//! Streaming-delta turn-loop tests, split from `tests.rs` by the
//! file-size ratchet (Rust ≤ 450 lines). Shares the parent module's
//! fixture/helpers via `super::`.

use crate::client::ScriptedModel;

use super::{TurnEvent, TurnOutcome, delta_texts, fixture, text_reply};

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
