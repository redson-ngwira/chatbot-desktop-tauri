//! Terminal host adapter. Tauri owns IPC and window lifecycle, while
//! agent-terminal owns PTY processes, session scope, and output buffers.

pub use redchats_agent_terminal::{
    CLOSE_GRACE, CloseOutcome, MAX_SESSIONS, MAX_TRANSCRIPT_BYTES, OutputBatch, PROGRESS_QUEUE_CAP,
    PhaseView, REQUIRED_QUEUE_CAP, SessionError, SessionId, SessionInfo, ShellKind, ShellProfile,
    TerminalCloseDto, TerminalInfoDto, TerminalPollDto, TerminalRegistry, TerminalResizeDto,
    TerminalStartDto, TerminalWriteDto, parse_wire, process, session, terminal_close, terminal_list,
    terminal_poll_output, terminal_resize, terminal_start, terminal_write,
};
