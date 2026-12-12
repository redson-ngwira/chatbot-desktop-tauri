//! Provider-reasoning persistence: intermediate round segments and
//! the final reply's thought body land in the transcript in order.

use redchats_protocol::Message;

use super::{TurnOutcome, fixture, text_reply, tool_reply};

#[test]
fn reasoning_and_lead_in_persist_as_intermediate_segment_before_tools() {
    let mut fx = fixture("reasoning-segment", &[]);
    std::fs::write(fx.root.join("notes.txt"), "alpha\n").unwrap();
    let mut tool_round = tool_reply("read_file", r#"{"path":"notes.txt"}"#);
    tool_round.text = "Let me read the notes first.".to_owned();
    tool_round.reasoning = "The user asked about the notes; read them.".to_owned();
    let mut final_round = text_reply("Here is what it says.");
    final_round.reasoning = "Summarize briefly.".to_owned();
    let mut model = crate::client::ScriptedModel::new(vec![tool_round, final_round]);

    let (outcome, _events) = fx.run("read notes", &mut model, 4);
    assert_eq!(
        outcome,
        TurnOutcome::Completed {
            text: "Here is what it says.".to_owned()
        }
    );
    let messages = fx.messages();
    assert_eq!(messages.len(), 4, "{messages:?}");
    // Round 1 segment sits BEFORE its tool row, thought body intact.
    match &messages[1] {
        Message::Assistant {
            text,
            thought_label,
            thought_body,
            ..
        } => {
            assert_eq!(text, "Let me read the notes first.");
            assert_eq!(thought_label.as_deref(), Some("Thought briefly"));
            assert_eq!(
                thought_body.as_deref(),
                Some("The user asked about the notes; read them.")
            );
        }
        other => panic!("message 1 is not the round segment: {other:?}"),
    }
    assert!(matches!(messages[2], Message::Tool { .. }));
    // Final reply carries its own round's reasoning.
    match &messages[3] {
        Message::Assistant {
            text, thought_body, ..
        } => {
            assert_eq!(text, "Here is what it says.");
            assert_eq!(thought_body.as_deref(), Some("Summarize briefly."));
        }
        other => panic!("message 3 is not the final assistant: {other:?}"),
    }
    fx.cleanup();
}
