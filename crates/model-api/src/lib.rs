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
//! Two stream dialects live here: the OpenAI-style
//! `data: {…choices[0].delta…}` / `data: [DONE]` stream a direct model
//! provider sends ([`SseParser`]), and the Redchats gateway's named
//! frames (`event: delta` carrying `{"text": …}`, `event: done`, …)
//! mirroring `readEvents` in
//! `packages/chat-ui/src/shared/lib/api.ts` ([`GatewayFrameParser`]).
//! Transports/dialing remain host work; both parsers are pure.

pub mod streaming;
pub mod transforms;

pub use streaming::{GatewayEvent, GatewayFrameParser, SseParser, StreamEvent};
pub use transforms::{
    ChatRequest, ModelApiError, Result, WireMessage, build_chat_request, build_chat_request_with,
    parse_completion_chunk, parse_reasoning_chunk,
};
