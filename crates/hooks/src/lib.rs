//! Lifecycle hooks: `hooks.json` discovery and command execution.
//!
//! # Contract (this crate's defined behaviour)
//!
//! Config shape follows Cursor's `hooks.json` v1
//! (`cursor.com/docs/hooks`, checked 2026-12-08):
//!
//! ```json
//! {"version": 1, "hooks": {"beforeShellExecution": [{"command": "..."}]}}
//! ```
//!
//! Extra per-command fields a Cursor file may carry (`type`, `matcher`,
//! `timeout`, `failClosed`, …) are tolerated and **ignored** this wave.
//! Unknown event names are preserved in [`discovery::HookConfig`] (so a
//! future event round-trips), but only the typed [`discovery::HookEvent`]
//! names can be run by the runner.
//!
//! Hook commands receive the caller-supplied payload JSON verbatim on
//! stdin and are run as `sh -c <command>` (Unix `sh` assumed). Hooks run
//! sequentially, in config order, and execution stops at the first deny.
//! Our stdout contract is the Cursor permission shape
//! `{"permission": "allow" | "deny", "user_message": string,
//! "agent_message": string}` (both messages optional), with these
//! fail-closed rules — deliberately stricter than Cursor's defaults
//! (Cursor denies on *invalid* stdout but fails open on crashes/timeouts
//! and non-`2` exits unless `failClosed: true`; we deny on all of them):
//!
//! 1. Exit `0`, empty/whitespace stdout → allow.
//! 2. Exit `0`, stdout JSON object with `"permission": "allow"`, or with
//!    no `permission` field → allow; non-empty `user_message` /
//!    `agent_message` strings are collected into
//!    [`execution::HookOutcome::messages`] (user first, then agent).
//! 3. `"permission": "deny"` → deny, `denied_by` = the command string.
//! 4. Any other `permission` value (`"ask"`, unknown, non-string),
//!    non-string message fields, non-empty stdout that is not a JSON
//!    object, or unparseable stdout → deny (fail-closed schema breach).
//! 5. Non-zero exit (any code, incl. `2`) → deny; stderr is collected.
//! 6. Timeout → the direct `sh` child is killed and the outcome is deny.
//!    Grandchildren/process groups are not managed this wave.
//! 7. Spawn/wait IO errors are the only `Err` path
//!    ([`execution::HookError`]); callers integrating hooks should treat
//!    `Err` as deny too (fail-closed at the integration point).
//!
//! stderr on a successful hook is also collected into `messages` as a
//! diagnostic. The default per-hook timeout is 10s
//! ([`execution::HookRunner::DEFAULT_TIMEOUT`]).
//!
//! # Trust boundary
//!
//! This crate never discovers or executes anything on its own: no wiring
//! into session/tool execution exists in this wave. A caller must
//! explicitly pick paths ([`discovery::load_from_paths`] /
//! [`discovery::default_search_paths`]) and explicitly call the runner.
//! Whether/when project-supplied `hooks.json` may run at all is an
//! integrating caller's trust decision, not made here.

pub mod discovery;
pub mod execution;

pub use discovery::{HookCommand, HookConfig, HookEvent};
pub use execution::{HookDecision, HookOutcome, HookRunner};
