//! Cooperative-cancellation turn-loop tests (no live model).

use redchats_protocol::Message;
use redchats_tools::ToolSpec;

use crate::client::{ModelClient, ModelReply, ToolCallReq};
use crate::session::turn_loop::{BeforeEditHook, TurnCancel, TurnOutcome, run_turn_ext_hooked};

use super::{TurnEvent, fixture};

/// Replies with one edit per round; on its second call it requests
/// cancellation from inside the model round (the deterministic seam
/// the loop checks before dispatching that reply's tools).
struct CancelOnSecondRound {
    calls: usize,
    cancel: TurnCancel,
}

impl CancelOnSecondRound {
    fn new(cancel: TurnCancel) -> Self {
        Self { calls: 0, cancel }
    }

    fn write_call(path: &str) -> ToolCallReq {
        ToolCallReq {
            name: "write_file".to_owned(),
            args_json: format!("{{\"path\":\"{path}\",\"content\":\"written by {path}\"}}"),
            id: None,
        }
    }
}

impl ModelClient for CancelOnSecondRound {
    fn complete(
        &mut self,
        _history: &[Message],
        _tools: &[ToolSpec],
    ) -> Result<ModelReply, String> {
        self.calls += 1;
        let call = if self.calls == 1 {
            Self::write_call("first.txt")
        } else {
            // Cancellation requested while the model round was in
            // flight: the loop must stop before dispatching this tool.
            self.cancel.cancel();
            Self::write_call("second.txt")
        };
        Ok(ModelReply { reasoning: String::new(), text: String::new(),
            tool_calls: vec![call],
        })
    }
}

#[test]
fn cancellation_stops_before_the_next_tool() {
    let mut fx = fixture("cancel-next-tool", &[]);
    let cancel = TurnCancel::new();
    let mut model = CancelOnSecondRound::new(cancel.clone());
    let mut events = Vec::new();
    let outcome = run_turn_ext_hooked(
        &mut fx.service,
        &fx.ctx,
        "edit two files",
        &mut model,
        &fx.handlers,
        &fx.guardian,
        &fx.policy,
        4,
        &mut events,
        None,
        0,
        &cancel,
        None,
    )
    .expect("run_turn_ext_hooked");

    assert_eq!(outcome, TurnOutcome::Cancelled);
    assert_eq!(model.calls, 2, "second model round was allowed to settle");
    assert_eq!(
        std::fs::read_to_string(fx.root.join("first.txt")).expect("first tool ran"),
        "written by first.txt"
    );
    assert!(
        !fx.root.join("second.txt").exists(),
        "the tool from the cancelled round must not run"
    );
    assert!(
        events
            .iter()
            .any(|event| matches!(event, TurnEvent::Cancelled)),
        "{events:?}"
    );
    assert!(
        !fx.messages().iter().any(|message| matches!(
            message,
            Message::Tool { target, .. } if target == "second.txt"
        )),
        "no tool row for second.txt: {:?}",
        fx.messages()
    );
    fx.cleanup();
}

#[test]
fn cancellation_before_start_runs_no_tool() {
    let mut fx = fixture("cancel-before-start", &[]);
    let cancel = TurnCancel::new();
    cancel.cancel();
    let mut model = CancelOnSecondRound::new(cancel.clone());
    let mut events = Vec::new();
    let outcome = run_turn_ext_hooked(
        &mut fx.service,
        &fx.ctx,
        "never run",
        &mut model,
        &fx.handlers,
        &fx.guardian,
        &fx.policy,
        4,
        &mut events,
        None,
        0,
        &cancel,
        None,
    )
    .expect("run_turn_ext_hooked");

    assert_eq!(outcome, TurnOutcome::Cancelled);
    assert_eq!(model.calls, 0, "no model round after a pre-start cancel");
    assert!(!fx.root.join("first.txt").exists());
    assert!(!fx.root.join("second.txt").exists());
    fx.cleanup();
}

#[test]
fn before_edit_hook_can_refuse_a_write() {
    let mut fx = fixture("before-edit-hook", &[]);
    let hook: BeforeEditHook = std::sync::Arc::new(|path| {
        if path == "blocked.txt" {
            Err("checkpoint failed: no snapshot".to_owned())
        } else {
            Ok(())
        }
    });
    let mut model = CancelOnSecondRound::new(TurnCancel::new());
    let mut events = Vec::new();
    // uses first.txt (allowed by the hook) — see the dedicated
    // refusal test below for the blocked path.
    let outcome = run_turn_ext_hooked(
        &mut fx.service,
        &fx.ctx,
        "write allowed",
        &mut model,
        &fx.handlers,
        &fx.guardian,
        &fx.policy,
        2,
        &mut events,
        None,
        0,
        &TurnCancel::default(),
        Some(&hook),
    )
    .expect("run_turn_ext_hooked");
    assert_eq!(outcome, TurnOutcome::MaxStepsExceeded);
    assert_eq!(
        std::fs::read_to_string(fx.root.join("first.txt")).expect("allowed write"),
        "written by first.txt"
    );

    let mut fx2 = fixture("before-edit-hook-refuse", &[]);
    let mut blocked = crate::client::ScriptedModel::new(vec![ModelReply { reasoning: String::new(), text: String::new(),
        tool_calls: vec![CancelOnSecondRound::write_call("blocked.txt")],
    }]);
    let mut events2 = Vec::new();
    let outcome2 = run_turn_ext_hooked(
        &mut fx2.service,
        &fx2.ctx,
        "write blocked",
        &mut blocked,
        &fx2.handlers,
        &fx2.guardian,
        &fx2.policy,
        1,
        &mut events2,
        None,
        0,
        &TurnCancel::default(),
        Some(&hook),
    )
    .expect("run_turn_ext_hooked");
    assert_eq!(outcome2, TurnOutcome::MaxStepsExceeded);
    assert!(
        !fx2.root.join("blocked.txt").exists(),
        "a hook error must refuse the edit"
    );
    assert!(
        fx2.messages().iter().any(|message| matches!(
            message,
            Message::Tool { stat: Some(stat), detail: Some(detail), .. }
                if stat == "error" && detail.contains("checkpoint failed")
        )),
        "{:?}",
        fx2.messages()
    );
    fx.cleanup();
    fx2.cleanup();
}
