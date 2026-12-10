use super::registry::{RegistryInner, SessionHandle};
use super::types::Phase;
use std::io::Read;
use std::sync::{Arc, Mutex};

pub(super) fn spawn_reader_thread(handle: Arc<SessionHandle>, mut reader: Box<dyn Read + Send>) {
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    let mut shared = handle
                        .shared
                        .lock()
                        .expect("terminal session lock poisoned");
                    shared.append_transcript(&buf[..n]);
                    shared.push_output(buf[..n].to_vec());
                }
                Err(_) => break, // unix EIO after child exit is EOF (RP-M2)
            }
        }
        handle
            .shared
            .lock()
            .expect("terminal session lock poisoned")
            .reader_done = true;
    });
}
pub(super) fn spawn_waiter_thread(
    registry: Arc<Mutex<RegistryInner>>,
    handle: Arc<SessionHandle>,
    mut child: Box<dyn portable_pty::Child + Send + Sync>,
) {
    std::thread::spawn(move || {
        let outcome = child.wait();
        let (exit_code, signal) = match outcome {
            Ok(status) => (Some(status.exit_code()), status.signal().map(str::to_owned)),
            Err(_) => (None, None),
        };
        // Generation-token removal guard (eng-11): only mutate state
        // when this exact handle is still the registered generation.
        let still_registered = {
            let inner = registry.lock().expect("terminal registry lock poisoned");
            inner
                .sessions
                .get(&handle.id)
                .is_some_and(|h| Arc::ptr_eq(h, &handle))
        };
        if still_registered {
            let mut shared = handle
                .shared
                .lock()
                .expect("terminal session lock poisoned");
            if !matches!(shared.phase, Phase::Closed) {
                shared.phase = Phase::Exited { exit_code, signal };
            }
        }
    });
}
