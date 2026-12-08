//! Agent-mode backend (rebuilt 2026-12-08).
//!
//! Replaces the deleted pre-rebuild `code/` tree (backup kept outside
//! the repo). Folder-per-responsibility layout mirroring the frontend
//! surfaces in `src/code-mode/`:
//!
//! - `protocol`   shared DTOs + event names (coordinator-owned base)
//! - `state`      application state (sessions, runs, checkpoints)
//! - `sessions`   session CRUD: list/create/fork/archive/pin/rename
//! - `catalog`    models, MCP servers, skills/plugins catalogs
//! - `observability` bounded diagnostics ring + init
//! - `turns`      agent turn loop: streaming, queue/steer, cancel
//! - `tools`      tool execution (edit/read/write/run/search/...)
//! - `approvals`  run modes, permissions, allowlists
//! - `checkpoints` pre-edit snapshots + undo
//! - `files`      tree, read/write documents, watcher, spill
//! - `git`        status, changes/staged/commits, branches, worktrees, PRs
//! - `search`     path find + content search modes
//! - `terminal`   PTY sessions for the terminal pane
//! - `tickets`    run/ticket commands + approved-shell chat resume
//! - `browser`    element pick, screenshots, annotate capture
//! - `canvas`     canvas artifact registry + list
//! - `host`       external editor, clipboard seams, worktree seams
//! - `worktree_create` `code_worktree_create` (P14, ratified)
//! - `preview`    dev-server preview panes
//!
//! Command names keep the existing `code_*` pins the frontend bridge
//! (`src/code-mode/bridge/`) already calls; new session/catalog
//! commands follow the same prefix.

pub mod approvals;
pub mod browser;
pub mod canvas;
pub mod catalog;
pub mod checkpoints;
pub mod files;
pub mod git;
pub mod host;
pub mod observability;
pub mod preview;
pub mod protocol;
pub mod search;
pub mod sessions;
pub mod spill;
pub mod state;
pub mod terminal;
pub mod tickets;
pub mod tools;
pub mod turns;
pub mod worktree_create;
