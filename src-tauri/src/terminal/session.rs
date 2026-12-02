use base64::{Engine, engine::general_purpose::STANDARD};
use portable_pty::{ChildKiller, MasterPty, native_pty_system};
use std::{
    collections::HashMap,
    io::{Read, Write},
    path::Path,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};
use tauri::ipc::Channel;

use super::{TerminalEvent, process};

const MAX_INPUT: usize = 32 * 1024;
const OUTPUT_PER_SECOND: usize = 512 * 1024;

type Sessions = Arc<Mutex<HashMap<String, Session>>>;

#[derive(Default)]
pub struct TerminalStore {
    pub(crate) inner: Sessions,
}

pub(crate) struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Arc<Mutex<Box<dyn Write + Send>>>,
    killer: Box<dyn ChildKiller + Send + Sync>,
    closed: Arc<AtomicBool>,
}

impl Drop for Session {
    fn drop(&mut self) {
        if !self.closed.swap(true, Ordering::AcqRel) {
            let _ = self.killer.kill();
        }
    }
}

pub fn open(
    sessions: Sessions,
    id: String,
    path: &Path,
    cols: u16,
    rows: u16,
    events: Channel<TerminalEvent>,
) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 64
        || !id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
    {
        return Err("Invalid terminal session.".into());
    }
    if !path.is_dir() {
        return Err("The project folder is unavailable.".into());
    }
    let mut active = sessions.lock().map_err(problem)?;
    if !active.is_empty() {
        return Err("Close the current terminal before opening another.".into());
    }
    let pair = native_pty_system()
        .openpty(process::size(cols, rows)?)
        .map_err(problem)?;
    let reader = pair.master.try_clone_reader().map_err(problem)?;
    let writer = Arc::new(Mutex::new(pair.master.take_writer().map_err(problem)?));
    let mut child = pair
        .slave
        .spawn_command(process::command(path))
        .map_err(problem)?;
    let killer = child.clone_killer();
    drop(pair.slave);
    let closed = Arc::new(AtomicBool::new(false));
    active.insert(
        id.clone(),
        Session {
            master: pair.master,
            writer,
            killer,
            closed: closed.clone(),
        },
    );
    let weak = Arc::downgrade(&sessions);
    let key = id.clone();
    let thread_closed = closed.clone();
    let launch = thread::Builder::new()
        .name("redchats-terminal".into())
        .spawn(move || {
            let result = forward(reader, &events, &thread_closed);
            if result.is_err() {
                let _ = child.kill();
            }
            let exit = child.wait().ok();
            thread_closed.store(true, Ordering::Release);
            if let Some(store) = weak.upgrade() {
                if let Ok(mut sessions) = store.lock() {
                    sessions.remove(&key);
                }
            }
            if let Err(message) = result {
                let _ = events.send(TerminalEvent::Error { message });
            }
            let _ = events.send(TerminalEvent::Exit {
                status: exit.map(|status| status.exit_code()),
            });
        });
    if let Err(error) = launch {
        active.remove(&id);
        return Err(problem(error));
    }
    Ok(())
}

fn forward(
    mut input: impl Read,
    events: &Channel<TerminalEvent>,
    closed: &AtomicBool,
) -> Result<(), String> {
    let mut buffer = [0_u8; 8192];
    let mut window = Instant::now();
    let mut sent = 0;
    loop {
        if closed.load(Ordering::Acquire) {
            return Ok(());
        }
        let count = match input.read(&mut buffer) {
            Ok(0) => return Ok(()),
            Ok(count) => count,
            #[cfg(unix)]
            Err(error) if error.raw_os_error() == Some(libc::EIO) => return Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(problem(error)),
        };
        events
            .send(TerminalEvent::Output {
                data: STANDARD.encode(&buffer[..count]),
            })
            .map_err(problem)?;
        sent += count;
        if sent >= OUTPUT_PER_SECOND || window.elapsed() >= Duration::from_secs(1) {
            if sent >= OUTPUT_PER_SECOND {
                thread::sleep(Duration::from_secs(1).saturating_sub(window.elapsed()));
            }
            window = Instant::now();
            sent = 0;
        }
    }
}

pub fn write(sessions: &Sessions, id: &str, bytes: &str) -> Result<(), String> {
    if bytes.len() > MAX_INPUT {
        return Err("Terminal input is too large.".into());
    }
    let writer = sessions
        .lock()
        .map_err(problem)?
        .get(id)
        .map(|session| session.writer.clone())
        .ok_or("Terminal has closed.")?;
    let mut output = writer.lock().map_err(problem)?;
    output
        .write_all(bytes.as_bytes())
        .and_then(|_| output.flush())
        .map_err(problem)
}

pub fn resize(sessions: &Sessions, id: &str, cols: u16, rows: u16) -> Result<(), String> {
    if let Some(session) = sessions.lock().map_err(problem)?.get(id) {
        session
            .master
            .resize(process::size(cols, rows)?)
            .map_err(problem)?;
    }
    Ok(())
}

pub fn close(sessions: &Sessions, id: &str) -> Result<(), String> {
    let session = sessions.lock().map_err(problem)?.remove(id);
    drop(session);
    Ok(())
}

fn problem(error: impl std::fmt::Display) -> String {
    format!("Terminal: {error}")
}
