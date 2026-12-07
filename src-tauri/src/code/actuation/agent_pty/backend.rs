//! Real agent-PTY backend (RP-U12): terminal public spawn API.

use super::{AGENT_PTY_COLS, AGENT_PTY_ROWS, AgentPtyBackend, AgentPtyHandle};

/// Real backend over the terminal module's public spawn API
/// (RP-I9 shell selection + `spawn_pty` at the fixed 120×40).
#[derive(Debug, Clone, Copy, Default)]
pub struct RealAgentPtyBackend;

impl AgentPtyBackend for RealAgentPtyBackend {
    fn spawn(&self, cwd: &std::path::Path) -> Result<Box<dyn AgentPtyHandle>, String> {
        use crate::terminal::process::{select_shell_from_env, spawn_pty};
        let profile = select_shell_from_env();
        let (process, child, reader) =
            spawn_pty(&profile, cwd, AGENT_PTY_COLS, AGENT_PTY_ROWS).map_err(|e| e.to_string())?;
        let (tx, rx) = std::sync::mpsc::channel::<Vec<u8>>();
        std::thread::spawn(move || {
            let mut reader = reader;
            let mut buf = [0u8; 4096];
            loop {
                match std::io::Read::read(&mut reader, &mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        if tx.send(buf[..n].to_vec()).is_err() {
                            break;
                        }
                    }
                }
            }
        });
        Ok(Box::new(RealHandle {
            process,
            child,
            rx,
            exited: None,
        }))
    }
}

struct RealHandle {
    process: crate::terminal::process::PtyProcess,
    child: crate::terminal::process::SpawnedChild,
    rx: std::sync::mpsc::Receiver<Vec<u8>>,
    exited: Option<Option<i32>>,
}

impl AgentPtyHandle for RealHandle {
    fn write(&mut self, bytes: &[u8]) -> Result<(), String> {
        self.process.write(bytes).map_err(|e| e.to_string())?;
        Ok(())
    }
    fn poll_output(&mut self) -> Vec<u8> {
        let mut out = Vec::new();
        while let Ok(chunk) = self.rx.try_recv() {
            out.extend(chunk);
        }
        out
    }
    fn try_wait(&mut self) -> Option<Option<i32>> {
        if self.exited.is_none() {
            match self.child.try_wait() {
                Ok(Some(status)) => self.exited = Some(Some(status.exit_code() as i32)),
                Ok(None) => return None,
                Err(_) => self.exited = Some(None),
            }
        }
        self.exited
    }
    fn interrupt_foreground(&mut self) -> Result<(), String> {
        self.process
            .write(&[0x03])
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    fn close(&mut self) -> Result<Option<i32>, String> {
        let _ = self.process.signal_close();
        match self.child.wait() {
            Ok(status) => Ok(Some(status.exit_code() as i32)),
            Err(e) => Err(e.to_string()),
        }
    }
}
