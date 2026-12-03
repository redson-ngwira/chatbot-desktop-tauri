mod context_window;
mod conversation;
mod ollama;
mod stream;

pub use context_window::LocalModel;
pub use conversation::{Call, Turn};
pub use ollama::Ollama;
