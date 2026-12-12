//! Agent-mode backend (rebuilt 2026-12-08).
//!
//! Replaces the deleted pre-rebuild `code/` tree (backup kept outside
//! the repo). Folder-per-responsibility layout mirroring the frontend
//! surfaces in `src/code-mode/`:
//!
//! - `protocol`   shared DTOs + event names (coordinator-owned base)
//! - `state`      application state (sessions, runs, tickets,
//!   grants, remembered projects, pending approvals)
//! - `sessions`   session CRUD: list/create/fork/archive/pin/rename
//! - `catalog`    models, MCP servers, skills/plugins catalogs
//! - `observability` bounded in-memory diagnostics ring + init
//! - `turns`      agent turn loop: streaming, queue/steer, cancel
//! - `tools`      tool catalogue seam over `redchats-tools`
//!   `builtin_specs` (dispatch itself lives in `tickets/dispatch.rs`)
//! - `approvals`  approval policy seam delegating to the
//!   `redchats-code-core` policy matrix + the shared Guardian
//!   (ticket minting/grants/execution stay in `tickets`)
//! - `checkpoints` pre-edit snapshot store (copy/restore under the
//!   code-core fence); journal undo stays separate (`code_undo` in
//!   `tickets/journal_cmds.rs` over `redchats-code-review`)
//! - `files`      tree, read/write documents, watcher, spill
//! - `git`        status, changes/staged/commits, branches, worktrees, PRs
//! - `search`     path find + content search modes
//! - `terminal`   seam re-exporting the sibling `crate::terminal`
//!   implementation (commands registered via `host_commands`)
//! - `tickets`    run/ticket commands + approved-shell chat resume
//! - `browser`    element pick, screenshots, annotate capture
//! - `canvas`     canvas artifact registry + list
//! - `home_layout` `~/.redchats/` + `<root>/.redchats/` folder tree
//!   (scaffold, home canvas library, Customize folder listings)
//! - `host`       external editor, clipboard seams, worktree seams,
//!   persisted project registry (`projects.json`)
//! - `plans`      per-session plan document store (`plans.json`
//!   beside the session store; `agent_plan_get`/`agent_plan_save`)
//! - `ide`        external-editor handoff (`agent_open_in_editor`:
//!   `$REDCHATS_EDITOR`, then cursor/code/codium, then platform opener)
//! - `worktree_create` `code_worktree_create` (P14, ratified)
//! - `preview`    seam re-exporting the sibling `crate::preview`
//!   implementation (commands registered via `host_commands`)
//!
//! Command names keep the existing `code_*` pins the frontend bridge
//! (`src/code-mode/bridge/`) already calls; new session/catalog
//! commands follow the same prefix.

pub mod approvals;
pub mod browser;
pub mod canvas;
pub mod catalog;
pub mod checkpoints;
pub mod context_usage;
pub mod edit_undo;
pub mod files;
pub mod git;
pub mod host;
pub mod home_layout;
pub mod hooks_gate;
pub mod ide;
pub(crate) mod mode_switch;
pub(crate) mod settings_store;
pub(crate) mod model_context;
pub mod observability;
pub mod plans;
pub mod preview;
pub mod queue;
pub mod protocol;
pub mod plugins;
pub mod repo_picker;
pub mod search;
pub mod sessions;
pub mod spill;
pub mod state;
pub mod terminal;
pub mod tickets;
pub mod tools;
pub mod turns;
pub mod worktree_create;
pub(crate) mod worktree_workers;

mod session_permissions;
pub(crate) mod skill_catalog;
mod agent_profiles;
