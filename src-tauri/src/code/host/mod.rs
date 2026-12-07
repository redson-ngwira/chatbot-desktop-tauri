//! Flow-fix host seams (RP-U22…U28): IPC-only internal seams with
//! no new command strings unless a pin amendment records one first.
//! This wave lands `lsp` (RP-U25); sibling seams (dragdrop RP-U28)
//! declare their modules here when they land.

pub mod editor;
pub mod lsp;
pub mod watcher;
