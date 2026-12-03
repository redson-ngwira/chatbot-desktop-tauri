use serde::Serialize;
#[cfg(target_os = "linux")]
use tauri::ipc::Channel;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum Stream {
    Stdout,
    Stderr,
}

#[derive(Serialize)]
pub struct CommandOutput {
    stream: Stream,
    bytes: Vec<u8>,
}

#[cfg(target_os = "linux")]
pub(super) fn emit(output: &Option<Channel<CommandOutput>>, stream: Stream, bytes: &[u8]) {
    if let Some(channel) = output
        && !bytes.is_empty()
    {
        let _ = channel.send(CommandOutput {
            stream,
            bytes: bytes.to_vec(),
        });
    }
}
