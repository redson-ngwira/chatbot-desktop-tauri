//! Model API client types and streaming.
//!
//! This crate is pure parsing/mapping for OpenAI-compatible chat
//! completions: serde wire types ([`ChatRequest`], [`WireMessage`]),
//! request building from `redchats-protocol` history
//! ([`build_chat_request`]), and an incremental SSE parser for
//! upstream provider streams ([`streaming::SseParser`]). It performs
//! no HTTP itself and reads no environment or cookie state; a host
//! transport feeds it text chunks.
//!
//! Scope honesty: the Redchats website gateway used by the current
//! clients is a different shape — `POST /api/conversations/{id}/messages`
//! answered with named SSE events (`event: delta` carrying `{"text": …}`,
//! `event: done`, …) parsed by `readEvents` in
//! `packages/chat-ui/src/shared/lib/api.ts`. This crate does **not**
//! parse that gateway dialect; it parses the OpenAI-style
//! `data: {…choices[0].delta…}` / `data: [DONE]` stream a direct
//! model provider sends. Translating between the two is host work.

pub mod streaming;
pub mod transforms;

pub use streaming::{SseParser, StreamEvent};
pub use transforms::{
    ChatRequest, ModelApiError, Result, WireMessage, build_chat_request, build_chat_request_with,
    parse_completion_chunk, parse_reasoning_chunk,
};
