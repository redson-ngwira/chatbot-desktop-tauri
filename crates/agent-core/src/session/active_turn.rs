//! Isolate a live turn from the shared session index during inference and tool execution.

use redchats_state::EngineState;
use redchats_thread_store::ThreadStoreFile;

use super::{SessionService, turn_loop::MAX_SUBAGENTS_PER_TURN};

impl SessionService {
    /// Reserve the IDs this turn can consume and copy just its conversation.
    /// Each child gets one user message, one assistant message, and one turn.
    /// The parent may append one extra assistant message if saving a plan fails.
    pub fn detach_turn(&mut self, thread_id: &str) -> Option<Self> {
        let thread = self.engine.get(thread_id)?.clone();
        let mut file = ThreadStoreFile::new();
        file.threads.push(thread);
        let mut engine = EngineState::from_thread_store(file);
        engine.advance_session_counter(self.engine.reserve_session_ids(MAX_SUBAGENTS_PER_TURN as u64));
        let mut detached = Self {
            engine,
            next_message_counter: self.next_message_counter,
            next_turn_id: self.next_turn_id,
            reserved_assistant_id: self.reserved_assistant_id.take(),
            assistant_ids_by_thread: Default::default(),
        };
        self.next_message_counter += 2 * MAX_SUBAGENTS_PER_TURN as u64 + 3;
        self.next_turn_id += MAX_SUBAGENTS_PER_TURN as u64 + 1;
        if let Some(id) = self.assistant_ids_by_thread.remove(thread_id) {
            detached.assistant_ids_by_thread.insert(thread_id.to_owned(), id);
        }
        Some(detached)
    }

    /// Merge the completed transcript and child sessions into the live index.
    /// Existing conversation metadata belongs to the shared index.
    pub fn merge_turn(&mut self, thread_id: &str, detached: Self, previous_rows: usize) {
        for thread in detached.engine.into_thread_store().threads.into_iter().rev() {
            if thread.id == thread_id {
                for message in thread.messages.into_iter().skip(previous_rows) {
                    self.engine.append_message_if_new(thread_id, message, "now");
                }
            } else {
                self.engine.adopt_session(thread);
            }
        }
    }
}

#[cfg(test)]
#[test]
fn detached_turns_merge_without_overwriting_metadata_or_colliding_ids() {
    use super::super::ApprovalMode;

    let mut shared = SessionService::new();
    let first = shared.create("First", "now", None);
    let second = shared.create("Second", "now", None);
    let first_message = shared.reserve_assistant_for(&first.id);
    let second_message = shared.reserve_assistant_for(&second.id);
    let mut first_turn = shared.detach_turn(&first.id).unwrap();
    let mut second_turn = shared.detach_turn(&second.id).unwrap();
    let turn_a = first_turn.begin_turn(&first.id, "model", ApprovalMode::AutoReview, ".".into());
    let turn_b = second_turn.begin_turn(&second.id, "model", ApprovalMode::AutoReview, ".".into());
    let child_a = first_turn.create("Worker A", "now", None);
    let child_b = second_turn.create("Worker B", "now", None);
    assert_ne!(turn_a.turn_id, turn_b.turn_id);
    assert_ne!(child_a.id, child_b.id);
    first_turn.append_user(&first.id, "Inspect", "now");
    first_turn.complete_assistant(&first.id, "A", None, "now");
    second_turn.append_user(&second.id, "Investigate", "now");
    second_turn.complete_assistant(&second.id, "B", None, "now");
    shared.engine_mut().rename(&first.id, "Renamed while running");
    for row in first_turn.engine().messages(&first.id).into_iter().take(1) {
        shared.engine_mut().append_message_if_new(&first.id, row, "now");
    }
    shared.merge_turn(&second.id, second_turn, 0);
    shared.merge_turn(&first.id, first_turn, 0);
    let first_record = shared.engine().get(&first.id).unwrap();
    let second_record = shared.engine().get(&second.id).unwrap();
    assert_eq!(first_record.title, "Renamed while running");
    assert_eq!(first_record.messages.len(), 2);
    assert_eq!(first_record.messages[1].id(), first_message);
    assert_eq!(second_record.messages[1].id(), second_message);
    assert_ne!(first_record.messages[0].id(), second_record.messages[0].id());
    assert!(shared.engine().get(&child_a.id).is_some());
    assert!(shared.engine().get(&child_b.id).is_some());
}
