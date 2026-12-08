//! state — agent-core's entry point to engine state.
//!
//! Minimal on purpose in this slice: the live store is
//! `redchats-state`'s `EngineState` (re-exported here), and the
//! protocol-facing service over it is
//! [`SessionService`](crate::session::SessionService) (re-exported
//! here too, since session state is what callers of this module
//! mean by "state"). Deeper state seams land with later waves.

pub use redchats_state::EngineState;

pub use crate::session::SessionService;
