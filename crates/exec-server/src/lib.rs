//! Exec server protocol and remote execution surface.
//!
//! NDJSON in, NDJSON out: [`serve`] reads one request line
//! ([`protocol::RequestLine`]) at a time and writes one response
//! line ([`protocol::ResponseLine`]) per non-blank request,
//! flushing after each. `ping` answers `pong`; `exec` runs through
//! the policy-gated `redchats-exec` runner. Malformed lines,
//! unknown methods, and denied execs produce shaped error
//! responses and never stop the loop.

pub mod protocol;
pub mod server;

pub use protocol::ExecReportWire;
pub use protocol::ExecRequest;
pub use protocol::ExecResponse;
pub use protocol::RequestLine;
pub use protocol::ResponseLine;
pub use server::ServeError;
pub use server::serve;
