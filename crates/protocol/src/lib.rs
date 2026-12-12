//! Shared protocol DTOs, events, items and error types.
//!
//! DTOs mirror our frontend contract (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md
//! for the crate anatomy): [`items`] and [`approvals`] carry the
//! chat/session and approval shapes from `src/code-mode/app/data.ts`,
//! `bridge/shapes/session.ts` and `bridge/approval.ts`;
//! [`capabilities`] carries the `ExecutionCapabilities` facts from
//! `bridge/shapes/run.ts`; [`budget`] carries the minimal token
//! accounting record. [`config`], [`dynamic_tools`], [`guardian`]
//! and [`hooks`] are reserved seams documented in place.

pub mod approvals;
pub mod budget;
pub mod capabilities;
pub mod config;
pub mod dynamic_tools;
pub mod guardian;
pub mod hooks;
pub mod items;

pub use approvals::{ApprovalDecision, Decision, PendingApproval};
pub use budget::TokenBudget;
pub use capabilities::{EnforcementLevel, ExecutionCapabilities, SandboxBackend};
pub use items::{
    AGENT_EVENT, AgentEvent, BuildTodo, ChangedFile, DiffLine, DiffLineKind, FILES_CHANGED_EVENT,
    Message, ModelInfo, SessionItem,
};
