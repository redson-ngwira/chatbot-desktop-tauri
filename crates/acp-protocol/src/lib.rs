//! Redchats' ACP-shaped wire protocol, for external agent hosts.
//!
//! These are our own definitions, informed by the module anatomy of
//! Zed's `acp_thread` crate (connection, content, submission, terminal,
//! and friends). They are intentionally *not* a claim of compatibility
//! with any particular version of Zed's Agent Client Protocol: a host
//! speaking this crate speaks Redchats' ACP-shaped protocol.
//!
//! All types are plain serde wire types with camelCase field names on
//! the wire (except where a module documents otherwise).

pub mod auth;
pub mod commands;
pub mod compaction;
pub mod config_options;
pub mod connection;
pub mod content;
pub mod diff;
pub mod elicitation;
pub mod mention;
pub mod notices;
pub mod prompt_capabilities;
pub mod subagents;
pub mod submission;
pub mod terminal;

pub use auth::{AuthMethod, AuthenticateRequest};
pub use commands::SlashCommand;
pub use compaction::{CompactRequest, CompactResponse};
pub use config_options::ConfigOption;
pub use connection::{
    AgentInfo, ClientCapabilities, InitializeRequest, InitializeResponse, SessionInfo, SessionOpen,
};
pub use content::ContentBlock;
pub use diff::DiffChange;
pub use elicitation::ElicitationCreate;
pub use mention::Mention;
pub use notices::{Notice, NoticeLevel};
pub use prompt_capabilities::PromptCapabilities;
pub use subagents::SubagentTask;
pub use submission::{PromptRequest, PromptResponse};
pub use terminal::{TerminalCommand, TerminalOutput};
