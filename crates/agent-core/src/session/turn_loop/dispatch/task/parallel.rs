//! Run a pair of independent investigations against the same workspace.

use super::{TaskRuntime, prepare_task, run_task};
use crate::client::ToolCallReq;
use crate::session::{SessionService, TurnContext};

use super::super::DispatchOutcome;

pub(in crate::session::turn_loop) fn dispatch_task_pair(
    calls: [&ToolCallReq; 2],
    service: &mut SessionService,
    parent: &TurnContext,
    runtime: &TaskRuntime<'_>,
) -> [DispatchOutcome; 2] {
    let jobs = calls.map(|call| {
        let args = serde_json::from_str::<serde_json::Value>(&call.args_json)
            .map_err(|_| DispatchOutcome::Error("Invalid subagent arguments.".into()))?;
        prepare_task(&args, service, parent, runtime).map(|task| {
            let isolated = service.isolate_delegated_turn(&task.context.thread_id);
            (task, isolated)
        })
    });

    std::thread::scope(|scope| {
        let handles = jobs.map(|job| job.map(|(task, mut isolated)| {
            let id = task.context.thread_id.clone();
            let handle = scope.spawn(move || {
                let outcome = run_task(task, &mut isolated, runtime, &mut Vec::new());
                (isolated, outcome)
            });
            (id, handle)
        }));
        handles.map(|handle| match handle {
            Ok((id, handle)) => match handle.join() {
                Ok((isolated, outcome)) => {
                    service.adopt_delegated_messages(&id, &isolated);
                    outcome
                }
                Err(_) => DispatchOutcome::Error(format!("subagent {id} stopped unexpectedly")),
            },
            Err(error) => error,
        })
    })
}
