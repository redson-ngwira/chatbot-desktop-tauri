//! tasks — a small in-memory task list owned by
//! [`EngineState`](crate::threads::EngineState).
//!
//! Deliberately minimal: insertion-ordered `TaskRecord`s with a monotonic
//! `task-{n}` id counter (deterministic, no wall clock). Blank titles are
//! a no-op everywhere, mirroring the session rename rule. Tasks are
//! in-memory only for now — they are not part of the persisted
//! `ThreadStoreFile`; that is a deliberate seam, not an oversight.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskRecord {
    pub id: String,
    pub title: String,
    pub done: bool,
}

/// Insertion-ordered task store with deterministic `task-{n}` ids.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct TaskStore {
    tasks: Vec<TaskRecord>,
    counter: u64,
}

impl TaskStore {
    pub fn new() -> Self {
        Self::default()
    }

    /// Append a task. Returns `None` (and consumes no id) for a blank
    /// title, mirroring the session rules; the title is trimmed.
    pub fn add(&mut self, title: &str) -> Option<TaskRecord> {
        let title = title.trim();
        if title.is_empty() {
            return None;
        }
        self.counter += 1;
        let record = TaskRecord {
            id: format!("task-{}", self.counter),
            title: title.to_owned(),
            done: false,
        };
        self.tasks.push(record.clone());
        Some(record)
    }

    /// All tasks in insertion order.
    pub fn list(&self) -> &[TaskRecord] {
        &self.tasks
    }

    pub fn get(&self, id: &str) -> Option<&TaskRecord> {
        self.tasks.iter().find(|task| task.id == id)
    }

    /// Rename with the session rule: blank titles are a no-op (`false`),
    /// titles are trimmed, unknown ids are `false`.
    pub fn rename(&mut self, id: &str, title: &str) -> bool {
        let title = title.trim();
        if title.is_empty() {
            return false;
        }
        match self.task_mut(id) {
            Some(task) => {
                task.title = title.to_owned();
                true
            }
            None => false,
        }
    }

    pub fn set_done(&mut self, id: &str, done: bool) -> bool {
        match self.task_mut(id) {
            Some(task) => {
                task.done = done;
                true
            }
            None => false,
        }
    }

    pub fn toggle_done(&mut self, id: &str) -> bool {
        match self.task_mut(id) {
            Some(task) => {
                task.done = !task.done;
                true
            }
            None => false,
        }
    }

    pub fn remove(&mut self, id: &str) -> bool {
        match self.tasks.iter().position(|task| task.id == id) {
            Some(index) => {
                self.tasks.remove(index);
                true
            }
            None => false,
        }
    }

    pub fn len(&self) -> usize {
        self.tasks.len()
    }

    pub fn is_empty(&self) -> bool {
        self.tasks.is_empty()
    }

    fn task_mut(&mut self, id: &str) -> Option<&mut TaskRecord> {
        self.tasks.iter_mut().find(|task| task.id == id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn add_assigns_monotonic_ids_in_insertion_order() {
        let mut store = TaskStore::new();
        assert!(store.is_empty());
        let first = store.add("  Write spec  ").unwrap();
        let second = store.add("Ship it").unwrap();
        assert_eq!(first.id, "task-1");
        assert_eq!(first.title, "Write spec");
        assert!(!first.done);
        assert_eq!(second.id, "task-2");
        assert_eq!(store.list(), &[first, second]);
        assert_eq!(store.len(), 2);
    }

    #[test]
    fn blank_add_is_noop_and_consumes_no_id() {
        let mut store = TaskStore::new();
        assert_eq!(store.add("   "), None);
        assert!(store.is_empty());
        assert_eq!(store.add("Real").unwrap().id, "task-1");
    }

    #[test]
    fn rename_trims_and_ignores_blank() {
        let mut store = TaskStore::new();
        let task = store.add("Draft").unwrap();
        assert!(!store.rename(&task.id, "  "));
        assert_eq!(store.get(&task.id).unwrap().title, "Draft");
        assert!(store.rename(&task.id, "  Final  "));
        assert_eq!(store.get(&task.id).unwrap().title, "Final");
        assert!(!store.rename("missing", "Nope"));
    }

    #[test]
    fn done_flags_and_remove() {
        let mut store = TaskStore::new();
        let task = store.add("Do it").unwrap();
        assert!(store.set_done(&task.id, true));
        assert!(store.get(&task.id).unwrap().done);
        assert!(store.toggle_done(&task.id));
        assert!(!store.get(&task.id).unwrap().done);
        assert!(!store.set_done("missing", true));
        assert!(!store.toggle_done("missing"));

        assert!(store.remove(&task.id));
        assert!(store.is_empty());
        assert!(!store.remove(&task.id));
    }
}
