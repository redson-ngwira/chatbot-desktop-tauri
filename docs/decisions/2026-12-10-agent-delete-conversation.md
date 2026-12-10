# Delete an Agent conversation

The desktop labels permanent conversation removal as Delete and names the conversation in its confirmation dialog. The Rust host checks that the session has no active turn and saves the remaining conversations before removing the in-memory copy. The frontend waits for that result before removing the thread from navigation and split panes. On failure the user sees the error and the conversation remains available.

Deletion removes the locally saved transcript and clears its queued messages and pending approval. Workspace files and checkpoints belong to the workspace and remain available. The older archive IPC command delegates to the same operation for compatibility.
