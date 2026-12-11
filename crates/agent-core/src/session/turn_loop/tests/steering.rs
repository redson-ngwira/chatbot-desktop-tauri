use super::*;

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
    let result = super::super::run_turn_observed(
        &mut f.service, &f.ctx, Some("Inspect the workspace"), &mut model,
        &f.handlers, &f.guardian, &f.policy, None, &mut Vec::new(), None, 0,
        &super::super::TurnCancel::default(), None, None, None, Some(&steer),
    ).expect("run turn");
    assert_eq!(result, TurnOutcome::Completed { text: "Finished".into() });
    assert_eq!(model.calls(), 13);
    let messages = f.messages();
    assert!(matches!(&messages[2], Message::User { text, .. } if text == "Include the config directory"));
    assert_eq!(messages.iter().filter(|message| matches!(message, Message::User { .. })).count(), 2);
    f.cleanup();
}
