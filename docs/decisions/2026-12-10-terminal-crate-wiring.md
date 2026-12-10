# Desktop terminal crate wiring

The production PTY registry, process handling, output buffers, and command delegates live in `redchats-agent-terminal`. The desktop host keeps IPC registration and window shutdown wiring. Moving the existing implementation preserves owner/project scoping, resize, polling, and close behavior without replacing the app's terminal with the older prototype.

The crate's original read-only session primitives remain available for a future Agent terminal. They are separate from the interactive terminal in the desktop pane. No model tool receives access to the user's terminal.

The Git whitespace check covers the move. Builds and native PTY behavior on Linux, macOS, and Windows remain unverified for this batch.
