//! Fenced filesystem access.
//!
//! The fence itself is **not** reimplemented here: this crate wraps
//! `redchats-code-core`'s path fence ([`fence`]) and adds size-capped
//! text reading and parent-creating writes ([`io`]) on top of it. See
//! the [`fence`] module docs for exactly which code-core functions are
//! delegated to and what that implies (lexical rules on top of
//! canonical containment).

pub mod fence;
pub mod io;

pub use fence::{
    CheckedTarget, FenceError, PathError, check_allowed, is_allowed, looks_binary,
    read_text_allowed,
};
pub use io::write_text_allowed;
