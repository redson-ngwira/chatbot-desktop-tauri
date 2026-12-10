# Undo for direct Agent edits

The Tauri host saves the prior text and a hash of the actual written text when `write_file` or `edit_file` changes a UTF-8 file that fits the 4 MiB Agent edit snapshot limit. It stores the record in local app data, scoped to the canonical workspace root, session, and tool message. Older edits without a saved record and edits without a usable snapshot have no undo action. Existing records remain readable.

The inline diff keeps the original file line numbers and computes over the changed window with surrounding context. If that window exceeds the preview budget, Undo can still be available. Other editor snapshots retain their 64 KiB limit.

Direct edit tools pass the checked original and committed replacement to review and Undo. Agent does not take another file snapshot after writing, so an external save after the edit cannot become part of its recorded diff or accepted Undo signature.

`agent_edit_undo_status` reports the state for up to 64 tool message IDs. `agent_undo_edit` resolves the workspace from the persisted session, checks the original successful tool row and path, and compares the current file with the saved hash. It restores the earlier text or removes a file created by that edit, then signals the existing file refresh event. A file that already matches the earlier state can be left as is. For several consecutive edits to the same file, restore in reverse order.

The session lock serializes the restore with Agent turns. An external editor can still write during the interval between comparison and the filesystem operation. Shell and browser mutations have no direct edit undo record. This action leaves the original transcript and diff available as history.

The IPC and review wiring were inspected in source. A desktop build and verification in a running app are pending.
