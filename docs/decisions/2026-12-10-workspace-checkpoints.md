# Workspace checkpoints

Each new checkpoint records a digest of its canonical workspace path. The Changes pane passes the workspace to list, restore, and delete. The desktop host checks that scope for all three operations, so two projects can safely have checkpoints for files with the same relative name.

Older records without workspace information remain in the local manifest and blob store. They are hidden from the workspace controls because their origin cannot be established. New snapshots use private atomic writes on Unix. Restore verifies the blob hash, replaces the file atomically, and notifies open file panes to refresh.

The regression fixture creates two workspaces with the same filename and checks that one cannot list, restore, or delete the other's checkpoints. Builds, tests, and verification in the desktop app remain pending.
